import express from "express";
import path from "path";
import fs from "fs";
import { createHash } from "crypto";
import { createServer as createViteServer } from "vite";
import { Resend } from "resend";
import Firecrawl from "@mendable/firecrawl-js";
import { GoogleAuth } from "google-auth-library";
import { isOfficialDossierSource, isResearchDossier } from "./src/dossier";
import { collectOfficialEvidence, exactEvidenceDate, financialReportingPeriodCount, mergeOfficialEvidenceAdmissions } from "./src/dossier-evidence";
import { dossierCompanyProfile } from "./src/dossier-companies";
import { renderDossierPdf, type DossierPdfPayload } from "./src/dossier-pdf";
import { assessDossierReadiness } from "./src/dossier-readiness";
import { extractPdfTextLocally } from "./src/pdf-text";
import { discoverIndexedOfficialSources } from "./src/fundamental-review-official-index";
import { larsenQuarterHighlights } from "./src/larsen-quarter-highlights";
import { hclQuarterEvidence } from "./src/hcl-quarter-evidence";
import { wiproQuarterEvidence } from "./src/wipro-quarter-evidence";
import { techmReviewedQuarterRows } from "./src/techm-reviewed-quarter-ledger";
import { persistentReviewedQuarterRows } from "./src/persistent-reviewed-quarter-ledger";
import { coforgeReviewedQuarterRows } from "./src/coforge-reviewed-quarter-ledger";
import { tcsReviewedQuarterRows } from "./src/tcs-reviewed-quarter-ledger";
import { containsReportedNumber, containsReportingPeriod, sourceLabelVariants } from "./src/fundamental-review-source-match";
import { officialDocumentFetch } from "./src/official-document-cache";
import { sameBasis, sameUnitFamily } from "./src/fcs-history-match";
import { retrieveGroundedFcsDocuments } from "./src/fcs-grounded-document-retrieval";
import { publicationDateSupported } from "./src/fcs-publication-date";
import { exchangeIssuerDomainHints } from "./src/fcs-exchange-issuer-domain";
import { discoverFcsIssuerDomains } from "./src/fcs-issuer-source-discovery";
import { metadataSourceCandidates } from "./src/fcs-metadata-source-candidates";
import { verifyDirectIssuerIdentity } from "./src/fcs-direct-issuer-identity";
import { cachedIssuerIdentity } from "./src/fcs-cached-issuer-identity";
import { discoverIssuerIndexLinks } from "./src/fcs-issuer-index-discovery";
import { executionHintText, nseFilingBelongsTo, profileCandidateUrls, profileExcludes, profileSeedPages, profileTrustedDomains, siteProfileFor } from "./src/fcs-site-profiles";
import { discoverFirecrawlFcsSources, latestResultsQuarterEnd, rankCompanyCandidates, isNonResultsDocument } from "./src/fcs-firecrawl-discovery";
import { createFirecrawlDocumentFetch } from "./src/fcs-firecrawl-document-fetch";
import { extractFcsFactors, fcsExtractionGenerationConfig } from "./src/fcs-factor-extraction";
import { selectFcsFactorContext, type FcsFactor } from "./src/fcs-factor-context";
import { nseStructuredFilingMatchesSymbol } from "./src/fcs-structured-issuer";
import { nseStructuredFilingContextLine } from "./src/fcs-nse-structured-filings";
import { withRateLimitRetry } from "./src/vertex-retry";
import { normalizeFcsComparisonValues, normalizeFcsPeriodLabel, sourceSupportsFcsUnit } from "./src/fcs-evidence-normalization";
import { computedMargin, guidanceBalancePeriodsSensible, guidanceUnitAlias, guidanceUnitKey, guidanceBasisKey, guidanceCroresPerUnit, nsePresentationsAllowed, assessGuidanceRow, pdfPageRowProblem, printedValueStatus, estimatedPublicationDate, fcsGuidanceGradeEnabled, GUIDANCE_GRADE_LABEL, guidanceVolumeValues, isExchangeHostUrl, latestHalfYearEnd, pickCompanyDomains, previousQuarterEnd, quarterMentioned } from "./src/fcs-guidance-grade";
import { ACCOUNTING_BASES, balanceSheetPeriodEnd } from "./src/fundamental-review-history";
import { rankSourcesForTargetPeriod } from "./src/fcs-target-source-ranking";
import { normalizeComparisonBasis } from "./src/fcs-comparison-basis";
import { isPrintedTotalDebtLabel, preferStandardMetrics } from "./src/fcs-standard-metrics";
import { createFcsScannedDocumentOcr, type CachedOcr, type OcrCache } from "./src/fcs-scanned-document-ocr";
import fundamentalMetricRegistry from "./data/fundamental-review-metric-taxonomy-v2.json" with { type: "json" };
import { infosysQuarterHighlights } from "./src/infosys-quarter-highlights";
import { buildExpectationDeliveryInputFromDossier } from "./src/dossier-expectation-bridge";
import {
  BMS_FACTOR_SCHEMA_DESCRIPTION,
  BMS_PUBLICATION_POLICY,
  assessBmsPublicationEligibility,
  factorAnalysisFromResearchContext,
  normalizeBmsFactorAnalysis,
} from "./src/bms-factor-schema";
import {
  assessExpectationDelivery,
  expectationDeliveryInputErrors,
  EXPECTATION_DELIVERY_RULES,
  EXPECTATION_DELIVERY_SCHEMA_VERSION,
  type ExpectationDeliveryInput,
} from "./src/expectation-delivery";
import {
  assessManagementGuidanceDelivery,
  MANAGEMENT_GUIDANCE_DELIVERY_RULES,
  MANAGEMENT_GUIDANCE_DELIVERY_SCHEMA_VERSION,
  type ManagementGuidanceDeliveryAssessment,
  type ManagementGuidanceDeliveryInput,
} from "./src/management-guidance-delivery";
import {
  createManagementGuidanceLedgerFromEnvironment,
  managementGuidanceLedgerInputErrors,
} from "./src/management-guidance-ledger";
import {
  buildManagementGuidanceExtractionRequestFromDossier,
  buildManagementGuidanceGeminiRequest,
  normalizeManagementGuidanceExtraction,
  type OfficialManagementEvidenceDocument,
} from "./src/management-guidance-extraction";
import { sanitizeDebtEquity } from "./src/peer-metric-validation";
import { enforceDeepDiveInvestmentBoundary } from "./src/deep-dive-investment-boundary";
import { mapBmsFactorMetric } from "./src/bms-factor-evidence";
import {
  cleanFundamentalReviewSymbol,
  normalizeFundamentalReviewJob,
  publishedFundamentalReviewResult,
  publicFundamentalReviewJob,
} from "./src/fundamental-review-contract";
import { createFundamentalReviewStoreFromEnvironment } from "./src/fundamental-review-store";
import { createFundamentalReviewQueueFromEnvironment } from "./src/fundamental-review-queue";
import {
  FundamentalReviewService,
  fundamentalReviewRuntimeConfigured,
} from "./src/fundamental-review-service";
import { createCanonicalEvidenceProviderFromEnvironment } from "./src/fundamental-review-evidence";
import { anchorsForEvidencePeriod, canonicalizeDynamicEvidence } from "./src/fundamental-review-dynamic-evidence";
import { createGoogleIdentityTokenProvider } from "./src/google-cloud-runtime";
import { buildFcsEvidencePreflightSnapshot, fcsEvidencePreflightForSymbol, providerAssistedFcsPreflight, withCurrentPublication } from "./src/fcs-evidence-preflight";
import { discoverTapetideFcsSources, fetchTapetideAnnualBalanceSheet, fetchTapetideFinancialCandidates, fetchTapetideQuarterlyFinancials, tapetideFcsConfigured, TapetideMcpClient } from "./src/tapetide-fcs-provider";
import { tapetideBalanceSheetEvidence } from "./src/tapetide-fcs-balance-sheet";
import { FINANCIAL_SECTOR_NOT_SUPPORTED_MESSAGE, isUnsupportedFinancialSector } from "./src/fcs-sector-support";
import { isUsableMarkdown, tapetideExecutionEvidence, type ExtractedRow, type ExtractedValue, type ValueRequest } from "./src/tapetide-fcs-documents";
import { OFFICIAL_FACTORS, latestProviderQuarter, mergeProviderEvidence, tapetideCanonicalEvidence } from "./src/tapetide-fcs-evidence";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT: number = Number(process.env.PORT) || 3005;
const SIGNAL_TRACKER_BUCKET = process.env.SIGNAL_TRACKER_BUCKET || "";
const SIGNAL_TRACKER_OBJECT = process.env.SIGNAL_TRACKER_OBJECT || "cohort-001/current.json";
const BMS_LIFECYCLE_FREEZE_DATE = process.env.BMS_LIFECYCLE_FREEZE_DATE || "2026-08-25";
const SIGNAL_TRACKER_CACHE_MS = 60_000;
const MOMENTUM_RADAR_BUCKET = process.env.MOMENTUM_RADAR_BUCKET || SIGNAL_TRACKER_BUCKET;
const MOMENTUM_RADAR_OBJECT = process.env.MOMENTUM_RADAR_OBJECT || "momentum-radar/current.json";
const FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET = process.env.FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET || "";
const MOMENTUM_RADAR_CACHE_MS = 5 * 60_000;
let signalTrackerCache: { expiresAt: number; payload: any } | null = null;
let momentumRadarCache: { expiresAt: number; payload: any } | null = null;
let fundamentalReviewService: FundamentalReviewService | null = null;
let canonicalEvidenceProvider: ReturnType<typeof createCanonicalEvidenceProviderFromEnvironment> | undefined;
let momentumRadarSymbolCache: Set<string> | null = null;
const fundamentalReviewWorkerIdentityTokenProvider = createGoogleIdentityTokenProvider();

function fundamentalReviewSupportedSymbols(): string[] {
  return [...new Set(String(process.env.FUNDAMENTAL_REVIEW_SUPPORTED_SYMBOLS || "")
    .split(",")
    .map((symbol) => cleanFundamentalReviewSymbol(symbol))
    .filter((symbol): symbol is string => Boolean(symbol)))];
}

function fundamentalReviewRequestScope(): "controlled_beta" | "radar_universe" {
  return process.env.FUNDAMENTAL_REVIEW_REQUEST_SCOPE === "radar_universe" || tapetideFcsConfigured() ? "radar_universe" : "controlled_beta";
}

function momentumRadarSymbols(): Set<string> {
  if (momentumRadarSymbolCache) return momentumRadarSymbolCache;
  try {
    const radarPath = path.resolve(process.cwd(), "src", "data", "bmsMomentumRadarExpanded.json");
    const radar = JSON.parse(fs.readFileSync(radarPath, "utf8"));
    momentumRadarSymbolCache = new Set((Array.isArray(radar?.companies) ? radar.companies : [])
      .map((company: any) => cleanFundamentalReviewSymbol(company?.symbol))
      .filter(Boolean));
  } catch (error: any) {
    console.error("[fundamental-review] unable to load Radar request universe:", error?.message || error);
    momentumRadarSymbolCache = new Set();
  }
  return momentumRadarSymbolCache;
}

function fundamentalReviewSymbolEnabled(symbol: string): boolean {
  return fundamentalReviewRequestScope() === "radar_universe"
    ? momentumRadarSymbols().has(symbol)
    : fundamentalReviewSupportedSymbols().includes(symbol);
}

/** Radar sector label ("Financial Services peer median" → "Financial Services"), when the radar has one. */
function radarSector(symbol: string): string | null {
  try {
    const radar = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "src", "data", "bmsMomentumRadarExpanded.json"), "utf8"));
    const company = (radar?.companies || []).find((item: any) => cleanFundamentalReviewSymbol(item?.symbol) === symbol);
    return company?.sector_benchmark ? String(company.sector_benchmark).replace(/\s*peer median$/i, "") : null;
  } catch {
    return null;
  }
}

type PublishedReviewSummary = { symbol: string; fcsPeriod: string; informationCutoff: string };
function runtimeFcsPreflightForSymbol(symbol: string, publications: PublishedReviewSummary[] = []) {
  return withCurrentPublication(providerAssistedFcsPreflight(fcsEvidencePreflightForSymbol(symbol), tapetideFcsConfigured()), publications);
}

function runtimeFcsPreflightSnapshot(publications: PublishedReviewSummary[] = []) {
  const snapshot = buildFcsEvidencePreflightSnapshot();
  const records = [...momentumRadarSymbols()].sort().map((symbol) => runtimeFcsPreflightForSymbol(symbol, publications));
  const blank = () => ({ report_ready: 0, high_probability: 0, provider_assisted: 0, partial: 0, unavailable: 0 });
  const byStatus = blank();
  const byCapSegment: Record<string, ReturnType<typeof blank>> = {};
  for (const record of records) {
    byStatus[record.status] += 1;
    byCapSegment[record.capSegment] ||= blank();
    byCapSegment[record.capSegment][record.status] += 1;
  }
  return {
    ...snapshot,
    policy: {
      ...snapshot.policy,
      requestEnablementRule: tapetideFcsConfigured()
        ? "Provider-assisted requests are enabled in the controlled beta for large- and mid-cap companies. Publication still requires original issuer or exchange evidence to pass all four evidence-family checks."
        : snapshot.policy.requestEnablementRule,
    },
    priorityBatch: { selection: "all_radar_companies" as const, targetCount: records.length, records },
    summary: { total: records.length, byStatus, byCapSegment },
  };
}

async function fundamentalReviewGatewayHeaders(url: string, includeContentType = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = includeContentType ? { "Content-Type": "application/json" } : {};
  if (process.env.FUNDAMENTAL_REVIEW_INTERNAL_TOKEN) {
    headers["x-fundamental-review-token"] = process.env.FUNDAMENTAL_REVIEW_INTERNAL_TOKEN;
  }
  if (process.env.FUNDAMENTAL_REVIEW_WORKER_IAM_AUTH === "true") {
    headers.Authorization = `Bearer ${await fundamentalReviewWorkerIdentityTokenProvider(url)}`;
  }
  return headers;
}

function getFundamentalReviewService(): FundamentalReviewService {
  if (fundamentalReviewService) return fundamentalReviewService;
  if (!fundamentalReviewRuntimeConfigured()) {
    throw new Error("The durable Fundamental Review runtime is not fully configured.");
  }
  fundamentalReviewService = new FundamentalReviewService({
    store: createFundamentalReviewStoreFromEnvironment(),
    queue: createFundamentalReviewQueueFromEnvironment(),
    evidenceUrl: String(process.env.FUNDAMENTAL_REVIEW_EVIDENCE_URL),
    scoringUrl: String(process.env.FUNDAMENTAL_REVIEW_SCORING_URL),
    internalToken: process.env.FUNDAMENTAL_REVIEW_INTERNAL_TOKEN,
    dossierToken: process.env.DOSSIER_INTERNAL_TOKEN,
    // A derived March quarter reads up to ~10 documents; deployments may allow more time.
    historyBudgetMs: Number(process.env.FCS_HISTORY_BUDGET_MS) || undefined,
    historyRequestMs: Number(process.env.FCS_HISTORY_REQUEST_MS) || undefined,
    historicalBackfillEnabled: process.env.FUNDAMENTAL_REVIEW_HISTORY_BACKFILL_ENABLED === "true",
    scoringIdentityTokenProvider: process.env.FUNDAMENTAL_REVIEW_SCORING_IAM_AUTH === "true"
      ? createGoogleIdentityTokenProvider()
      : undefined,
  });
  return fundamentalReviewService;
}

function hasFundamentalReviewInternalAccess(req: express.Request): boolean {
  const expected = String(process.env.FUNDAMENTAL_REVIEW_INTERNAL_TOKEN || "");
  return Boolean(expected) && req.header("x-fundamental-review-token") === expected;
}

function hasFcsEvidenceOrchestratorAccess(req: express.Request): boolean {
  if (hasFundamentalReviewInternalAccess(req)) return true;
  const expected = String(process.env.DOSSIER_INTERNAL_TOKEN || "");
  return Boolean(expected) && req.header("x-dossier-token") === expected;
}

function getCanonicalEvidenceProvider() {
  if (canonicalEvidenceProvider !== undefined) return canonicalEvidenceProvider;
  canonicalEvidenceProvider = createCanonicalEvidenceProviderFromEnvironment();
  return canonicalEvidenceProvider;
}

async function readCloudForwardValidation(): Promise<any> {
  if (!SIGNAL_TRACKER_BUCKET) throw new Error("SIGNAL_TRACKER_BUCKET is not configured");
  if (signalTrackerCache && signalTrackerCache.expiresAt > Date.now()) {
    return signalTrackerCache.payload;
  }

  const tokenResponse = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } },
  );
  if (!tokenResponse.ok) throw new Error(`Metadata token request failed: ${tokenResponse.status}`);
  const tokenPayload = await tokenResponse.json() as { access_token?: string };
  if (!tokenPayload.access_token) throw new Error("Metadata token response did not contain an access token");

  const objectName = encodeURIComponent(SIGNAL_TRACKER_OBJECT);
  const objectResponse = await fetch(
    `https://storage.googleapis.com/download/storage/v1/b/${encodeURIComponent(SIGNAL_TRACKER_BUCKET)}/o/${objectName}?alt=media`,
    { headers: { Authorization: `Bearer ${tokenPayload.access_token}` } },
  );
  if (!objectResponse.ok) throw new Error(`Forward-validation object request failed: ${objectResponse.status}`);
  const payload = await objectResponse.json();
  signalTrackerCache = { expiresAt: Date.now() + SIGNAL_TRACKER_CACHE_MS, payload };
  return payload;
}

async function readCloudMomentumRadar(): Promise<any> {
  if (!MOMENTUM_RADAR_BUCKET) throw new Error("MOMENTUM_RADAR_BUCKET is not configured");
  if (momentumRadarCache && momentumRadarCache.expiresAt > Date.now()) return momentumRadarCache.payload;
  const tokenResponse = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } },
  );
  if (!tokenResponse.ok) throw new Error(`Metadata token request failed: ${tokenResponse.status}`);
  const tokenPayload = await tokenResponse.json() as { access_token?: string };
  if (!tokenPayload.access_token) throw new Error("Metadata token response did not contain an access token");
  const objectName = encodeURIComponent(MOMENTUM_RADAR_OBJECT);
  const response = await fetch(
    `https://storage.googleapis.com/download/storage/v1/b/${encodeURIComponent(MOMENTUM_RADAR_BUCKET)}/o/${objectName}?alt=media`,
    { headers: { Authorization: `Bearer ${tokenPayload.access_token}` } },
  );
  if (!response.ok) throw new Error(`Momentum Radar object request failed: ${response.status}`);
  const payload = await response.json();
  momentumRadarCache = { expiresAt: Date.now() + MOMENTUM_RADAR_CACHE_MS, payload };
  return payload;
}

async function archiveFundamentalReviewDocument(bytes: Buffer, sha256: string, mediaType: string): Promise<string | null> {
  if (!FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET) return null;
  const accessToken = await googleAccessToken();
  const extension = mediaType.includes("pdf") ? "pdf" : mediaType.includes("html") ? "html" : mediaType.includes("json") ? "json"
    : mediaType.includes("markdown") ? "md" : "bin";
  const objectName = `fundamental-review-evidence/${sha256}.${extension}`;
  const response = await fetch(
    `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET)}/o?uploadType=media&name=${encodeURIComponent(objectName)}&ifGenerationMatch=0`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": mediaType || "application/octet-stream",
        "x-goog-content-sha256": sha256,
      },
      body: bytes,
    },
  );
  if (!response.ok && response.status !== 412) throw new Error(`Evidence archive upload failed: ${response.status}`);
  return `gs://${FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET}/${objectName}`;
}

async function metadataAccessToken(): Promise<string> {
  const tokenResponse = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    { headers: { "Metadata-Flavor": "Google" } },
  );
  if (!tokenResponse.ok) throw new Error(`Metadata token request failed: ${tokenResponse.status}`);
  const tokenPayload = await tokenResponse.json() as { access_token?: string };
  if (!tokenPayload.access_token) throw new Error("Metadata token response did not contain an access token");
  return tokenPayload.access_token;
}

// Cloud Run uses the metadata server. A local run (no metadata server, no K_SERVICE)
// falls back to Application Default Credentials so evidence can still be archived.
async function googleAccessToken(): Promise<string> {
  try { return await metadataAccessToken(); }
  catch (error) {
    if (process.env.K_SERVICE) throw error;
    const token = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getAccessToken();
    if (!token) throw error;
    return token;
  }
}

/** OCR text is cached beside the archived evidence, keyed by the PDF's SHA-256. */
const fundamentalReviewOcrCache: OcrCache = {
  async get(sha256) {
    if (!FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET || !/^[a-f0-9]{64}$/.test(sha256)) return null;
    const objectName = encodeURIComponent(`fundamental-review-ocr/${sha256}.json`);
    const response = await fetch(`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET)}/o/${objectName}?alt=media`,
      { headers: { Authorization: `Bearer ${await googleAccessToken()}` } });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`OCR cache read failed: ${response.status}`);
    return await response.json() as CachedOcr;
  },
  async put(sha256, value) {
    if (!FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET || !/^[a-f0-9]{64}$/.test(sha256)) return;
    const response = await fetch(`https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET)}/o?uploadType=media&name=${encodeURIComponent(`fundamental-review-ocr/${sha256}.json`)}&ifGenerationMatch=0`,
      { method: "POST", headers: { Authorization: `Bearer ${await googleAccessToken()}`, "Content-Type": "application/json" }, body: JSON.stringify(value) });
    if (!response.ok && response.status !== 412) throw new Error(`OCR cache write failed: ${response.status}`);
  },
};

/** Off unless FCS_OCR_ENABLED=true and a Document AI OCR processor is configured. */
function createFundamentalReviewOcr() {
  const processor = String(process.env.FCS_OCR_PROCESSOR || "").trim();
  if (process.env.FCS_OCR_ENABLED !== "true" || !processor) return null;
  try {
    return createFcsScannedDocumentOcr({ processor, accessToken: googleAccessToken, cache: fundamentalReviewOcrCache });
  } catch (error) {
    console.error("[fundamental-review] OCR disabled:", error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * Download a parsed document's full Markdown from its listing link (a plain
 * HTTP request, not a plan tool call). The Tapetide token is sent only to
 * Tapetide's own hosts. Any failure returns null so read_document is used.
 */
async function fetchTapetideMarkdown(url: string): Promise<string | null> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    const tapetideHost = parsed.hostname === "tapetide.com" || parsed.hostname.endsWith(".tapetide.com");
    const response = await fetch(parsed, { signal: AbortSignal.timeout(30_000), headers: {
      Accept: "text/markdown, text/plain;q=0.9, */*;q=0.1",
      ...(tapetideHost && process.env.TAPETIDE_TOKEN ? { Authorization: `Bearer ${process.env.TAPETIDE_TOKEN}` } : {}) } });
    if (!response.ok || Number(response.headers.get("content-length") || 0) > 5 * 1024 * 1024) return null;
    const text = await response.text();
    return isUsableMarkdown(text) ? text : null;
  } catch {
    return null;
  }
}

/** Registered Execution metrics and their units, as offered to the document extractor. */
function executionMetricDefinitions() {
  return Object.entries(fundamentalMetricRegistry.metrics as Record<string, any>)
    .filter(([, definition]) => definition.factor_id === "execution")
    .map(([metric, definition]) => ({ metric, units: [...definition.allowed_units] as string[] }));
}

/** Model proposes Execution rows from Tapetide-parsed document text; the caller verifies each in that text. */
async function extractExecutionRowsFromDocument(input: { text: string; targetPeriodEnd: string; docType: string;
  metrics: Array<{ metric: string; units: string[] }>; labelHints?: string[] }): Promise<ExtractedRow[]> {
  const model = process.env.DOSSIER_MODEL || "gemini-2.5-flash";
  // Full concall transcripts state KPIs anywhere; ~120k chars keeps one bounded model call.
  const text = input.text.length > 120_000 ? input.text.slice(0, 120_000) : input.text;
  const schema = { type: "OBJECT", required: ["rows"], properties: { rows: { type: "ARRAY", items: { type: "OBJECT",
    required: ["factor", "metricName", "previousPeriod", "currentPeriod", "previousPeriodEndDate", "currentPeriodEndDate",
      "previousValue", "currentValue", "unit", "quotedLabel", "comparisonBasis"], properties: {
      factor: { type: "STRING", enum: ["execution"] }, metricName: { type: "STRING", enum: input.metrics.map((item) => item.metric) },
      previousPeriod: { type: "STRING" }, currentPeriod: { type: "STRING" }, previousPeriodEndDate: { type: "STRING" },
      currentPeriodEndDate: { type: "STRING" }, previousValue: { type: "NUMBER" }, currentValue: { type: "NUMBER" },
      unit: { type: "STRING" }, previousUnit: { type: "STRING" }, quotedLabel: { type: "STRING" },
      comparisonBasis: { type: "STRING", enum: ["same_quarter_prior_year", "sequential_quarter", "point_in_time_prior_period"] } } } } } };
  const prompt = `From this company ${input.docType} text, extract up to three EXECUTION comparisons for the quarter ending ${input.targetPeriodEnd}. `
    + `Execution means operating delivery: order book or order inflow, sales/production volumes, deal wins (TCV), capacity utilisation, store count, market share, or named business segment revenue. `
    + `Prefer order_book when stated (balance as at ${input.targetPeriodEnd} versus the previous quarter end or a year earlier, point_in_time_prior_period). `
    + `Each row: both values must be printed in THIS text with their periods; copy numbers and the unit exactly as printed (e.g. "motorcycles"); `
    + `quotedLabel = the exact printed words naming the measure, as they appear beside the numbers; previousPeriod and currentPeriod = the period wording exactly as printed near those numbers (e.g. "Q1 of FY26"); `
    + `currentPeriodEndDate must be ${input.targetPeriodEnd}; give period end dates as YYYY-MM-DD. Never compute, infer or convert values. `
    + `Never use revenue, profit, EBITDA or margins. Return {"rows": []} if nothing qualifies.\n\n`
    + `Report the company's own main business first (e.g. the parent brand's total volumes), before subsidiaries or joint ventures.\n\n`
    + (input.labelHints?.length ? `This is an earlier quarter of a series: report FIRST the measure printed as ${JSON.stringify(input.labelHints)} (the same business and row the later quarter used), not other businesses or subsidiaries.\n\n` : "")
    + `Allowed metrics and units: ${JSON.stringify(input.metrics)}\n\nDOCUMENT TEXT:\n${text}`;
  const { rows } = await extractFcsFactors(["execution"], async (_factor, attempt) => {
    const response: any = await getGenAI().models.generateContent({ model, contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json", responseSchema: schema, ...fcsExtractionGenerationConfig(model, attempt) } });
    return { text: String(response?.text || ""), finishReason: response?.candidates?.[0]?.finishReason, usageMetadata: response?.usageMetadata };
  });
  return rows as ExtractedRow[];
}

/**
 * Single printed figures (full-year totals, a stated fourth quarter) for the derived
 * March quarter. The model only copies what is printed; the caller verifies each value
 * beside its label and period in the same text and does the arithmetic itself.
 */
async function extractExecutionValuesFromDocument(input: { text: string; docType: string; requests: ValueRequest[] }): Promise<ExtractedValue[]> {
  const model = process.env.DOSSIER_MODEL || "gemini-2.5-flash";
  const text = input.text.length > 120_000 ? input.text.slice(0, 120_000) : input.text;
  const schema = { type: "OBJECT", required: ["rows"], properties: { rows: { type: "ARRAY", items: { type: "OBJECT",
    required: ["factor", "key", "value", "unit", "quotedLabel", "periodWording"], properties: {
      factor: { type: "STRING", enum: ["execution"] }, key: { type: "STRING", enum: input.requests.map((item) => item.key) },
      value: { type: "NUMBER" }, unit: { type: "STRING" }, quotedLabel: { type: "STRING" }, periodWording: { type: "STRING" } } } } } };
  const prompt = `From this company ${input.docType} text, find each requested figure ONLY if it is printed as a single number for exactly that period. `
    + `value = the number exactly as printed (e.g. 12.27 for "12.27 lakh motorcycles"); unit = the unit words exactly as printed including any scale word (e.g. "lakh motorcycles", "Rs crores"); `
    + `quotedLabel = the printed words naming the measure beside the number; periodWording = the period words exactly as printed near the number (e.g. "full financial year", "FY26", "4th Quarter"). `
    + `Never compute, add, subtract, infer or convert. Skip growth rates, percentages, approximate figures like "over 1 million", and partial periods (nine months, half year, a single month). `
    + `Return {"rows": []} if none is printed.\n\nRequested figures: ${JSON.stringify(input.requests)}\n\nDOCUMENT TEXT:\n${text}`;
  const { rows } = await extractFcsFactors(["execution"], async (_factor, attempt) => {
    const response: any = await getGenAI().models.generateContent({ model, contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json", responseSchema: schema, ...fcsExtractionGenerationConfig(model, attempt) } });
    return { text: String(response?.text || ""), finishReason: response?.candidates?.[0]?.finishReason, usageMetadata: response?.usageMetadata };
  });
  return rows as ExtractedValue[];
}

function readFrozenForwardValidation(): any {
  const trackerPath = path.join(process.cwd(), "src", "data", "signalTrackerCohort001.json");
  return JSON.parse(fs.readFileSync(trackerPath, "utf-8"));
}

let resend: Resend | null = null;
let firecrawl: Firecrawl | null = null;
let genAI: GoogleGenAI | null = null;
const managementGuidanceLedger = createManagementGuidanceLedgerFromEnvironment();

function getGenAI(): GoogleGenAI {
  if (!genAI) {
    console.log("[GENAI] Initializing Google Gen AI Client (Vertex AI)...");
    genAI = new GoogleGenAI({
      vertexai: true,
      project: process.env.GCP_PROJECT_ID || 'your-gcp-project-id',
      location: process.env.GCP_REGION || 'us-central1',
    });
    // A quota burst (HTTP 429) is retried after a pause instead of failing the request.
    const generateContent = genAI.models.generateContent.bind(genAI.models);
    genAI.models.generateContent = ((params: Parameters<typeof generateContent>[0]) =>
      withRateLimitRetry(() => generateContent(params))) as typeof generateContent;
  }
  return genAI;
}

function lifecycleQualification(
  input: ExpectationDeliveryInput,
  assessment: ReturnType<typeof assessExpectationDelivery>,
  managementAssessment: ManagementGuidanceDeliveryAssessment | null,
) {
  const hardUnknown = input.qualityGates.some(gate => gate.severity === "hard" && gate.result === "unknown");
  const status = assessment.qualityStatus === "fail"
    ? "not_qualified"
    : hardUnknown || !managementAssessment || managementAssessment.score === null || assessment.deliveryCoverage < 60
      ? "insufficient_evidence"
      : assessment.qualityStatus === "watch" || managementAssessment.band === "mixed_delivery"
        ? "qualified_with_caution"
        : "qualified";
  const reasons = [
    ...assessment.hardGateFailures.map(label => `Failed hard gate: ${label}.`),
    ...assessment.softWarnings.map(label => `Quality warning: ${label}.`),
    ...(managementAssessment?.reasons || []),
    ...(hardUnknown ? ["One or more required business-quality checks lack supporting evidence."] : []),
    ...(!managementAssessment ? ["There is not yet enough history to judge management's delivery record."] : []),
    ...(assessment.deliveryCoverage < 60 ? ["Comparable measurable-delivery coverage is below 60%."] : []),
  ];
  return { status, reasons: [...new Set(reasons)] };
}

function getResend() {
  if (!resend && process.env.RESEND_API_KEY) {
    resend = new Resend(process.env.RESEND_API_KEY);
  }
  return resend;
}

function getFirecrawl() {
  if (!firecrawl && process.env.FIRECRAWL_API_KEY) {
    console.log("[SCRAPER] Initializing Unified Firecrawl Client (v4.x)...");
    firecrawl = new Firecrawl({ apiKey: process.env.FIRECRAWL_API_KEY });
  }
  return firecrawl;
}
// Lightweight JSON shell sanitizer — strips fences and citation markers but does NOT
// touch ₹ or % signs. Use this for endpoints whose JSON contains markdown string
// fields (earningsSnapshot etc.) where those characters must be preserved.
function sanitizeJsonShell(jsonText: string): string {
  if (!jsonText) return "";
  let cleaned = jsonText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/, "");
    cleaned = cleaned.trim();
  }
  cleaned = cleaned.replace(/"\s*\.?\s*\[\d+\]/g, '"');
  cleaned = cleaned.replace(/(\b\d+(?:\.\d+)?\b)\s*\.?\s*\[\d+\]/g, '$1');
  cleaned = cleaned.replace(/(\btrue\b|\bfalse\b)\s*\.?\s*\[\d+\]/gi, '$1');
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

// Fix markdown tables that Gemini collapsed onto a single line, or that arrived with
// escape sequences left as literal text (the model sometimes double-escapes them inside
// the JSON payload, so JSON.parse leaves "\n"/"\t" as visible characters rather than
// real newlines). Both break markdown table parsing on the client.
function repairMarkdownTables(text: string): string {
  if (!text) return text;
  const repaired = text
    // Turn literal escape sequences back into real characters.
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    // Replace || (two consecutive pipe chars) with a newline between them, restoring
    // proper table row boundaries when Gemini omits the newline in the JSON string.
    .replace(/\|\|/g, '|\n|');

  // Gemini occasionally wraps every value inside a Markdown table in literal
  // double quotes. They add no meaning and make narrow report panes harder to read.
  return repaired
    .split('\n')
    .map(line => /^\s*\|/.test(line) ? line.replace(/"/g, '') : line)
    .join('\n');
}

function sanitizeGroundingJson(jsonText: string): string {
  if (!jsonText) return "";
  let cleaned = jsonText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/, "");
    cleaned = cleaned.trim();
  }
  cleaned = cleaned.replace(/"\s*\.?\s*\[\d+\]/g, '"');
  cleaned = cleaned.replace(/(\b\d+(?:\.\d+)?\b)\s*\.?\s*\[\d+\]/g, '$1');
  cleaned = cleaned.replace(/(\btrue\b|\bfalse\b)\s*\.?\s*\[\d+\]/gi, '$1');
  
  // Strip ₹ and % only in numeric contexts (after a digit) so they don't block
  // JSON.parse on chart/benchmark number fields. This preserves % inside markdown
  // strings like "EBITDA Margin (%)" where % is NOT preceded by a digit.
  cleaned = cleaned.replace(/₹\s?/g, "");
  cleaned = cleaned.replace(/(\d)%/g, "$1");

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

// ── Company / ticker disambiguation ────────────────────────────────────────────
// A single source of truth that maps a free-text search term ("Apollo") to ONE
// canonical NSE company, so the report and the price always refer to the SAME stock.
// Gemini does the disambiguation (it knows the Apollo family and their relative market
// caps; Yahoo search is useless for Indian names), and Yahoo verifies each symbol
// actually trades. We default to the largest-cap match.

// Fetch Yahoo chart metadata for a fully-suffixed symbol (e.g. "APOLLOHOSP.NS").
async function yahooChartMeta(symbol: string): Promise<any | null> {
  try {
    const r = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`,
      { headers: { "User-Agent": "Mozilla/5.0 (compatible; EquityAI/1.0)" } }
    );
    if (!r.ok) return null;
    const j: any = await r.json();
    const meta = j?.chart?.result?.[0]?.meta;
    return (meta && typeof meta.regularMarketPrice === "number" && meta.regularMarketPrice > 0) ? meta : null;
  } catch { return null; }
}

// Verify a base symbol exists on NSE (preferred) then BSE. Returns the canonical record or null.
async function verifyNseBse(base: string): Promise<{ symbol: string; name: string; exchange: string; price: number } | null> {
  for (const suffix of [".NS", ".BO"]) {
    const meta = await yahooChartMeta(base + suffix);
    if (meta) {
      return {
        symbol: base,
        name: meta.longName || meta.shortName || base,
        exchange: meta.fullExchangeName || (suffix === ".NS" ? "NSE" : "BSE"),
        price: meta.regularMarketPrice,
      };
    }
  }
  return null;
}


interface ResolvedCompany {
  query: string;
  resolvedSymbol: string;
  companyName: string;
  exchange: string;
  ambiguous: boolean;
  candidates: { symbol: string; name: string; exchange: string }[];
}

// ── Hardcoded alias overrides ───────────────────────────────────────────────────
// The most commonly searched / most confusable NSE names map to their EXACT trading
// symbol here, so popular searches resolve instantly and never depend on the AI step.
// The AI resolver remains the fallback for anything not listed.
// NOTE: HDFC Ltd merged into HDFC Bank (Jul 2023) and its ticker is delisted, so every
// "HDFC"/"HDFC Bank" search maps to the live symbol HDFCBANK.
const ALIAS_TABLE: { symbol: string; name: string; aliases: string[] }[] = [
  { symbol: "BAJAJ-AUTO", name: "Bajaj Auto Limited", aliases: ["bajaj auto", "bajajauto"] },
  { symbol: "BAJFINANCE", name: "Bajaj Finance Limited", aliases: ["bajaj finance", "bajaj fin", "bajfinance"] },
  { symbol: "BAJAJFINSV", name: "Bajaj Finserv Limited", aliases: ["bajaj finserv", "bajaj fin serv", "bajajfinsv"] },
  { symbol: "APOLLOHOSP", name: "Apollo Hospitals Enterprise Limited", aliases: ["apollo hospitals", "apollo hospital", "apollohosp"] },
  { symbol: "APOLLOTYRE", name: "Apollo Tyres Limited", aliases: ["apollo tyres", "apollo tyre", "apollotyre"] },
  { symbol: "TATAMOTORS", name: "Tata Motors Limited", aliases: ["tata motors", "tata motor", "tatamotors"] },
  { symbol: "TCS", name: "Tata Consultancy Services Limited", aliases: ["tcs", "tata consultancy", "tata consultancy services"] },
  { symbol: "TATASTEEL", name: "Tata Steel Limited", aliases: ["tata steel", "tatasteel"] },
  { symbol: "HDFCBANK", name: "HDFC Bank Limited", aliases: ["hdfc bank", "hdfcbank", "hdfc", "hdfc ltd", "housing development finance"] },
  { symbol: "ICICIBANK", name: "ICICI Bank Limited", aliases: ["icici bank", "icicibank", "icici"] },
  { symbol: "SBIN", name: "State Bank of India", aliases: ["sbi", "state bank", "state bank of india", "sbin"] },
  { symbol: "RELIANCE", name: "Reliance Industries Limited", aliases: ["reliance", "reliance industries", "ril"] },
  { symbol: "WIPRO", name: "Wipro Limited", aliases: ["wipro"] },
  { symbol: "INFY", name: "Infosys Limited", aliases: ["infosys", "infy"] },
  { symbol: "HINDUNILVR", name: "Hindustan Unilever Limited", aliases: ["hul", "hindustan unilever", "hindustan lever", "hindunilvr"] },
  { symbol: "MARUTI", name: "Maruti Suzuki India Limited", aliases: ["maruti", "maruti suzuki"] },
  { symbol: "AXISBANK", name: "Axis Bank Limited", aliases: ["axis bank", "axisbank", "axis"] },
  { symbol: "KOTAKBANK", name: "Kotak Mahindra Bank Limited", aliases: ["kotak bank", "kotak mahindra bank", "kotak mahindra", "kotakbank", "kotak"] },
  { symbol: "LT", name: "Larsen & Toubro Limited", aliases: ["l&t", "lt", "larsen", "larsen & toubro", "larsen and toubro", "l and t", "l & t"] },
  { symbol: "ADANIENT", name: "Adani Enterprises Limited", aliases: ["adani enterprises", "adani ent", "adanient"] },
  { symbol: "ADANIPORTS", name: "Adani Ports and Special Economic Zone Limited", aliases: ["adani ports", "adani port", "adaniports"] },
  { symbol: "ULTRACEMCO", name: "UltraTech Cement Limited", aliases: ["ultratech", "ultratech cement", "ultra tech", "ultracemco"] },
  { symbol: "ASIANPAINT", name: "Asian Paints Limited", aliases: ["asian paints", "asian paint", "asianpaint"] },
  { symbol: "NESTLEIND", name: "Nestle India Limited", aliases: ["nestle", "nestle india", "nestleind"] },
  { symbol: "TITAN", name: "Titan Company Limited", aliases: ["titan", "titan company"] },
  { symbol: "SUNPHARMA", name: "Sun Pharmaceutical Industries Limited", aliases: ["sun pharma", "sun pharmaceutical", "sunpharma"] },
  { symbol: "DRREDDY", name: "Dr. Reddy's Laboratories Limited", aliases: ["dr reddy", "dr reddys", "dr. reddy", "dr reddys labs", "reddys laboratories", "drreddy"] },
  { symbol: "CIPLA", name: "Cipla Limited", aliases: ["cipla"] },
];

const aliasNormalize = (s: string): string => s.toLowerCase().trim().replace(/\s+/g, " ");
const aliasStrip = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Two lookups: exact (normalised) and punctuation-stripped (so "L&T", "l & t", "l and t"
// and "lt" all collapse to the same key). First registration wins on any collision.
const ALIAS_EXACT = new Map<string, { symbol: string; name: string }>();
const ALIAS_STRIPPED = new Map<string, { symbol: string; name: string }>();
for (const e of ALIAS_TABLE) {
  const v = { symbol: e.symbol, name: e.name };
  for (const key of [e.symbol, ...e.aliases]) {
    const n = aliasNormalize(key);
    if (n && !ALIAS_EXACT.has(n)) ALIAS_EXACT.set(n, v);
    const s = aliasStrip(key);
    if (s && !ALIAS_STRIPPED.has(s)) ALIAS_STRIPPED.set(s, v);
  }
}

function lookupAlias(clean: string): { symbol: string; name: string } | null {
  return ALIAS_EXACT.get(aliasNormalize(clean)) || ALIAS_STRIPPED.get(aliasStrip(clean)) || null;
}

// ── Typeahead company list (full NSE equity market) ──────────────────────────────
// A static, local list of EVERY actively-traded NSE-listed company (EQ + BE series,
// ~2,300 symbols incl. all midcaps and smallcaps), powering the search-box
// autocomplete. Sourced from NSE's public EQUITY_L.csv and loaded once at startup
// from nse_equities.json ({ s: symbol, n: name }). Searching it is pure string
// matching — NO AI, NO report generation — so suggestions are instant and free. When
// a user picks a suggestion the frontend uses that EXACT symbol directly, bypassing
// the resolver entirely (zero ambiguity).
interface CompanyEntry { symbol: string; name: string }
const NSE_EQUITIES: CompanyEntry[] = (() => {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "nse_equities.json"), "utf-8");
    const arr = JSON.parse(raw) as { s: string; n: string }[];
    return arr.map((e) => ({ symbol: String(e.s).toUpperCase(), name: String(e.n) }));
  } catch (e) {
    console.warn("nse_equities.json not loaded — typeahead will return empty:", (e as any)?.message);
    return [];
  }
})();

// Committed fallback seeds so the landing page ALWAYS renders instantly, even on a cold
// instance with an empty in-memory cache. Fresh data then replaces these in the background.
const loadJson = (file: string, fallback: any) => {
  try { return JSON.parse(fs.readFileSync(path.join(process.cwd(), file), "utf-8")); }
  catch { return fallback; }
};
const WATCHLIST_SEED = loadJson("watchlist-seed.json", { nonBanking: [], nbfc: [] });
const SPOTLIGHT_SEED = loadJson("spotlight-seed.json", {});

// Rank matches so the most relevant company surfaces first. Lower score = better;
// ties break to the shorter symbol (the primary listing) then alphabetically.
//   0 exact symbol · 1 symbol prefix · 2 name prefix · 3 any name-word prefix
//   4 symbol substring · 5 name substring · skip otherwise
function searchCompanies(query: string, limit = 8): CompanyEntry[] {
  const q = (query || "").trim();
  if (q.length < 2) return [];
  const U = q.toUpperCase();
  const L = q.toLowerCase();
  const scored: { e: CompanyEntry; score: number }[] = [];
  for (const e of NSE_EQUITIES) {
    const sym = e.symbol;
    const nameL = e.name.toLowerCase();
    let score = -1;
    if (sym === U) score = 0;
    else if (sym.startsWith(U)) score = 1;
    else if (nameL.startsWith(L)) score = 2;
    else if (nameL.split(/[^a-z0-9]+/).some((w) => w.startsWith(L))) score = 3;
    else if (sym.includes(U)) score = 4;
    else if (nameL.includes(L)) score = 5;
    if (score >= 0) scored.push({ e, score });
  }
  scored.sort((a, b) =>
    a.score !== b.score ? a.score - b.score :
    a.e.symbol.length !== b.e.symbol.length ? a.e.symbol.length - b.e.symbol.length :
    a.e.symbol.localeCompare(b.e.symbol)
  );
  return scored.slice(0, limit).map((x) => x.e);
}

async function resolveCompany(query: string): Promise<ResolvedCompany> {
  const raw = (query || "").trim();
  const clean = raw.toUpperCase().replace(".NS", "").replace(".BO", "").trim();

  // ── STEP 1: DIRECT TICKER VERIFICATION — HIGHEST PRIORITY ─────────────────────
  // If the user typed something that looks like an exact ticker symbol, check it
  // straight against Yahoo as <SYMBOL>.NS (then .BO). If it returns a real, priced
  // listing we trust it immediately — no alias table, no AI resolver. This makes
  // EVERY valid NSE ticker resolve correctly (all midcaps/smallcaps included, not
  // just the handful in the alias table) and stops the AI from "correcting" a real
  // ticker to the wrong company (the VISL → Visaka Industries bug).
  //
  // We gate this on a symbol-like shape: a single token (no spaces) that is either
  // all-uppercase or contains a digit/hyphen. That keeps a Title-case company NAME
  // like "Apollo" out of this fast path so it still flows to the name-aware alias/AI
  // steps below — important because "APOLLO" is itself a real ticker (Apollo Micro
  // Systems), but someone typing "Apollo" almost always means the largest Apollo.
  const symbolLike =
    !!clean &&
    !/\s/.test(raw) &&
    /^[A-Z0-9&.\-]{1,20}$/.test(clean) &&
    (raw === raw.toUpperCase() || /[0-9-]/.test(raw));
  if (symbolLike) {
    const direct = await verifyNseBse(clean);
    if (direct) {
      return {
        query: clean,
        resolvedSymbol: direct.symbol,
        companyName: direct.name,
        exchange: direct.exchange,
        ambiguous: false,
        candidates: [{ symbol: direct.symbol, name: direct.name, exchange: direct.exchange }],
      };
    }
  }

  // ── STEP 2: HARDCODED ALIAS TABLE — SECOND PRIORITY ───────────────────────────
  // Reached only when the input is NOT a valid ticker on its own. Handles common
  // name abbreviations that don't trade under that string: SBI→SBIN, L&T→LT,
  // HUL→HINDUNILVR, "Bajaj Auto"→BAJAJ-AUTO, etc. Instant, no AI.
  const aliasHit = lookupAlias(clean);
  if (aliasHit) {
    return {
      query: clean,
      resolvedSymbol: aliasHit.symbol,
      companyName: aliasHit.name,
      exchange: "NSE",
      ambiguous: false,
      candidates: [{ symbol: aliasHit.symbol, name: aliasHit.name, exchange: "NSE" }],
    };
  }

  // ── STEP 3: AI RESOLVER — LAST RESORT ─────────────────────────────────────────
  // Reached only when the input is neither a valid ticker nor a known alias — i.e. a
  // natural-language company or family name ("Apollo", "Reliance"). Gemini picks the
  // single most likely NSE company and Yahoo verifies it actually trades.

  const norm = (c: any) => ({ name: String(c?.name || "").trim(), symbol: String(c?.symbol || "").toUpperCase().replace(/[^A-Z0-9&-]/g, "") });

  let bestMatch: { name: string; symbol: string } | null = null;
  let alternatives: { name: string; symbol: string }[] = [];
  try {
    const ai = getGenAI();
    const res = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [{ text:
`Identify the single NSE-listed (India) company a user most likely means when they search "${clean}".

Rules:
- If the search SPECIFICALLY names a company, return THAT exact company — do NOT substitute a larger sibling. Examples: "BAJAJ AUTO" -> Bajaj Auto (symbol BAJAJ-AUTO), NOT Bajaj Finance; "BAJAJ FINANCE" -> Bajaj Finance (BAJFINANCE); "BAJAJ FINSERV" -> Bajaj Finserv (BAJAJFINSV); "APOLLO HOSPITALS" -> Apollo Hospitals (APOLLOHOSP); "APOLLO MICRO" -> Apollo Micro Systems (APOLLO); "TATA MOTORS" -> Tata Motors (TATAMOTORS).
- ONLY if the search is a GENERIC family term that matches several companies with no further qualifier (e.g. just "BAJAJ", "APOLLO", "TATA", "MAHINDRA") should bestMatch be the LARGEST by market capitalisation (e.g. "BAJAJ" -> BAJFINANCE, "TATA" -> TCS, "MAHINDRA" -> M&M, "APOLLO" -> APOLLOHOSP).
- If the search is already an exact NSE symbol, return that company.

Return JSON with: bestMatch (the single chosen company) and alternatives (other NSE companies matching the search, largest first). Use exact NSE trading symbols in uppercase with NO exchange suffix; preserve hyphens (e.g. BAJAJ-AUTO) and ampersands (e.g. M&M).` }] }],
      config: {
        responseMimeType: "application/json",
        maxOutputTokens: 2048,
        responseSchema: {
          type: "OBJECT",
          properties: {
            bestMatch: { type: "OBJECT", properties: { name: { type: "STRING" }, symbol: { type: "STRING" } }, required: ["name", "symbol"] },
            alternatives: { type: "ARRAY", items: { type: "OBJECT", properties: { name: { type: "STRING" }, symbol: { type: "STRING" } }, required: ["name", "symbol"] } },
          },
          required: ["bestMatch"],
        },
      },
    });
    const parsed = JSON.parse(sanitizeJsonShell(res.text || "{}"));
    if (parsed.bestMatch?.symbol) bestMatch = norm(parsed.bestMatch);
    alternatives = (parsed.alternatives || []).map(norm).filter((c: any) => c.symbol);
  } catch { /* Gemini unavailable — fall back to the raw term below */ }

  // Build an ordered, de-duped candidate list: bestMatch FIRST (so a specific search wins),
  // then alternatives, then the raw term as a last resort.
  const ordered: { name: string; symbol: string }[] = [];
  const pushUnique = (c: { name: string; symbol: string }) => { if (c.symbol && !ordered.some((o) => o.symbol === c.symbol)) ordered.push(c); };
  if (bestMatch) pushUnique(bestMatch);
  alternatives.forEach(pushUnique);
  pushUnique({ name: clean, symbol: clean });

  // Verify each candidate actually trades on Yahoo (parallel); preserve priority order.
  const checked = await Promise.all(
    ordered.map(async (c) => {
      const v = await verifyNseBse(c.symbol);
      return v ? { name: c.name || v.name, symbol: v.symbol, exchange: v.exchange } : null;
    })
  );
  const verified = checked.filter(Boolean) as { name: string; symbol: string; exchange: string }[];

  // The resolved company is the FIRST verified candidate in priority order — i.e. the
  // specific bestMatch when it exists and trades, NOT merely the largest sibling.
  const resolved = verified[0] || null;
  return {
    query: clean,
    resolvedSymbol: resolved?.symbol || clean,
    companyName: resolved?.name || clean,
    exchange: resolved?.exchange || "NSE",
    ambiguous: verified.length > 1,
    candidates: verified,
  };
}

// Problem 1: Financial keywords for scraped content validation
const FINANCIAL_KW = ['revenue','profit','earnings','crore','quarterly','eps','pe','roce','management','results','annual','balance sheet','cash flow','dividend','market cap','turnover','ebitda','net income','shares','stock'];

function isFinancialContent(text: string): boolean {
  const lower = text.toLowerCase();
  return FINANCIAL_KW.filter(kw => lower.includes(kw)).length >= 3;
}

// Normalise special characters in ticker for web search queries only.
// & → "and", - → space, . → space. The original ticker is always preserved in prompts and the UI.
function searchQueryTicker(ticker: string): string {
  return ticker.replace(/&/g, 'and').replace(/-/g, ' ').replace(/\./g, ' ').trim();
}

// NSE website navigation phrases that indicate wrong content was scraped or generated
const NSE_NAV_PHRASES = [
  'Website Navigation', 'NSE India website offers', 'navigation options including',
  'Option Chain', 'Market Turnover'
];

// Additional phrases that indicate a report contains generic NSE/navigation content rather than company data
const REPORT_NAV_PHRASES = [
  'Website Navigation', 'NSE India website offers',
  'overview of the NSE India website', 'navigation options'
];

// Universal navigation/menu detection for scraped content and generated reports
function looksLikeNavMenu(text: string): boolean {
  const first500 = text.substring(0, 500);
  // Single-word line heuristic (classic nav menu pattern)
  const singleWordLines = first500.split('\n').filter(line => {
    const t = line.trim();
    return t.length > 0 && /^[A-Za-z\-]+$/.test(t) && !t.includes(' ');
  });
  if (singleWordLines.length >= 5) return true;
  // Specific NSE website phrases (first 300 chars is sufficient signal)
  const first300 = text.substring(0, 300);
  if (NSE_NAV_PHRASES.some(p => first300.includes(p))) return true;
  // "Derivatives" as a standalone bullet or line in first 300 chars
  const lines300 = first300.split('\n');
  if (lines300.some(l => {
    const t = l.trim();
    return t === 'Derivatives' || /^[-*•]\s*Derivatives\s*$/.test(t);
  })) return true;
  return false;
}

// Hard-rejection patterns for scraped content — any match means discard
const SCRAPE_REJECT_PATTERNS = [
  'export to excel', 'notebook ai', 'summary chart analysis peers',
  'website navigation', 'nse india website offers', 'navigation options including',
];

// Returns true only if the scraped text is genuine company-specific financial content
function isScrapedContentUsable(text: string): boolean {
  if (!text || text.length < 100) return false;
  const lower = text.toLowerCase();
  if (SCRAPE_REJECT_PATTERNS.some(p => lower.includes(p))) return false;

  const first500 = text.substring(0, 500);
  // "Follow" as a standalone word (Screener.in follow button) or exchange label lines
  if (/\bFollow\b/.test(first500)) return false;
  if (/(?:BSE|NSE):\n/.test(first500)) return false;

  if (looksLikeNavMenu(text)) return false;

  // Reject if >30% of non-empty lines in the first 1000 chars have fewer than 3 words
  const first1000Lines = text.substring(0, 1000).split('\n').filter(l => l.trim().length > 0);
  if (first1000Lines.length > 0) {
    const shortLines = first1000Lines.filter(l => l.trim().split(/\s+/).length < 3);
    if (shortLines.length / first1000Lines.length > 0.3) return false;
  }

  return isFinancialContent(text);
}

// Validate a generated report for quality — returns reason so caller can decide retry strategy
function isReportValid(text: string): { valid: boolean; reason?: string } {
  if (!text || text.length < 800) return { valid: false, reason: 'too_short' };
  const failPhrases = ['Export to Excel', 'Notebook AI', 'Summary Chart', 'Website Navigation'];
  if (failPhrases.some(p => text.includes(p))) return { valid: false, reason: 'nav_content' };
  if (REPORT_NAV_PHRASES.some(p => text.includes(p))) return { valid: false, reason: 'nav_content' };
  // More than 5 lines with fewer than 3 words in the first 500 chars → nav-like output
  const first500Lines = text.substring(0, 500).split('\n').filter(l => l.trim().length > 0);
  const tinyLines = first500Lines.filter(l => l.trim().split(/\s+/).length < 3);
  if (tinyLines.length > 5) return { valid: false, reason: 'nav_content' };
  return { valid: true };
}

// Mandatory preamble injected into every Gemini analysis prompt for all modes
function buildAnalystPreamble(ticker: string): string {
  return `You are an institutional equity research analyst. Generate a complete original investment research report for ${ticker} listed on NSE India.

STRICT RULES:
1. Write entirely in your own analytical voice — do not copy or reformat any scraped content
2. Do not reproduce website navigation text, menu items, or raw data tables
3. Do not summarise what a website says — analyse the company itself
4. Use the context provided only to extract specific data points like revenue figures or management quotes
5. If the context contains website navigation or non-financial content, ignore it completely and rely on your own knowledge and search grounding
6. Your report must contain original analysis, investment thesis, risks and opportunities
7. When referring to this company, always use either its full proper name (e.g. "HDFC Bank Limited") or its exact NSE ticker symbol as provided: ${ticker}. Do NOT invent, shorten, or abbreviate the ticker into any other code — for example, never write "HDBK" for HDFCBANK, or any other variant. Use only "${ticker}" or the full company name.

BALANCED & RIGOROUS ANALYSIS (MANDATORY — these enforce objectivity, not a positive slant):
8. EQUAL-WEIGHT BEAR CASE: Wherever the report presents a bull case or investment thesis, the bear case / downside analysis must be given EQUAL weight, depth and word count. It must be a genuine, rigorous stress-test of the thesis — not a token list of risks. If the bull case runs three paragraphs, the bear case must run three paragraphs of comparable specificity and conviction.
9. HUNT FOR RED FLAGS: Actively investigate and PROMINENTLY report any of the following that exist — never omit or soft-pedal them: corporate governance red flags, promoter share-pledging levels, auditor qualifications or resignations, related-party transactions, the multi-year debt trajectory, and any SEBI / stock-exchange regulatory actions, fines, or investigations. These are the issues retail investors most often miss and most need to know.
10. LEAD WITH BAD NEWS: If the most recent quarterly results show a decline in revenue or net profit (YoY or QoQ), OR if FII (foreign institutional) ownership has fallen materially, you MUST state this explicitly in the opening Executive Summary. Do not bury it deeper in the report.
11. KEY RISKS — MINIMUM THREE: Within the risk/bear discussion include a clearly labelled "Key Risks" list of at least 3 specific, concrete, company-specific risks grounded in actual data (e.g. "promoter pledge at 45% of holding", "receivable days up from 60 to 95", "AGR dues of ₹X cr due by FY26"). Generic risks such as "market risk", "global headwinds", "competition" or "regulatory risk" do NOT count toward the minimum.
12. JUSTIFIED RESEARCH STANCE: State a clear evidence-based stance and justify it with SPECIFIC data points, not general sentiment. Use NEGATIVE or CAUTIOUS without hesitation when the data warrants it — do not default to a positive or hopeful tone. This stance prioritises further research; it is not a trading instruction. Include a single line in EXACTLY this format (on its own line):
SIGNAL: <POSITIVE|NEGATIVE|NEUTRAL|CAUTIOUS> — <one sentence citing the specific data that drove this call>
POSITIVE = constructive evidence, NEGATIVE = deteriorating evidence, NEUTRAL = balanced evidence, CAUTIOUS = real unresolved concerns warranting caution. Never translate these labels into buy, sell, hold, entry, exit, target-price or stop-loss instructions.
13. PRESERVE STRUCTURE: Keep the report's existing section structure and layout. These rules strengthen the rigour, balance and honesty of the content WITHIN those sections; they do not add or remove top-level sections.

`;
}

// Warning prepended to scraped context block in every Stage 2 prompt
const SCRAPED_CONTEXT_WARNING = `IMPORTANT INSTRUCTION: The text below is raw scraped data from financial websites. Do NOT summarise, reproduce, or reformat this raw data. Use it only as background reference to extract specific data points (revenue numbers, management quotes). Your response must be entirely your own original analytical writing.\n\n`;

// Flexible scorecard parser for filings mode — handles all Gemini format variants:
//   "Transcript Transparency: 8"       (target plain-text format)
//   "**Transcript Transparency**: 8"   (bold label)
//   "Transcript Transparency - 8"      (dash separator)
//   "Transcript Transparency — 8"      (em dash)
//   "Transcript Transparency (8)"      (parentheses)
//   "Transcript Transparency: 8/10"    (with /10 suffix)
//   "| Transcript Transparency | 8 |"  (markdown table row)
function parseFilingsScore(text: string, label: string): number | null {
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    // Plain text with colon, dash, em-dash, or open-paren — allow optional bold markers
    new RegExp(`\\*{0,2}${esc}\\*{0,2}\\s*[:\\-—(]+\\s*\\[?(\\d+(?:\\.\\d+)?)(?:\\/10)?`, 'i'),
    // Markdown table row: | Label | 8 | or | Label | 8/10 |
    new RegExp(`\\|\\s*\\*{0,2}${esc}\\*{0,2}\\s*\\|\\s*(\\d+(?:\\.\\d+)?)(?:\\/10)?`, 'i'),
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const v = parseFloat(m[1]);
      if (!isNaN(v) && v >= 0 && v <= 10) return Math.min(Math.max(Math.round(v), 1), 10);
    }
  }
  return null;
}

// Problem 3: Universal confidence scoring based on report length
function assessConfidence(reportText: string): 'high' | 'medium' | 'low' {
  const len = (reportText || "").length;
  if (len > 3000) return 'high';
  if (len >= 1000) return 'medium';
  return 'low';
}

// Problem 2: Pure synchronous pattern-based ticker validation — zero API calls
const BLOCKED_TICKERS = new Set([
  'TEST','FAKE','HELLO','GARBAGE','DUMMY','SAMPLE','EXAMPLE','XYZGARBAGE',
  'RANDOM','NOTHING','INVALID','NOTASTOCK','BLAH','FOO','BAR','QWE',
  'ASDF','ZXCV','ABC','XYZ','AAAA','BBBB','CCCC','XXXX','YYYY','ZZZZ',
  'NULL','UNDEFINED','NONE'
]);

function validateTicker(ticker: string): { isValid: boolean } {
  const t = ticker.trim();
  if (t.length < 2 || t.length > 15)       return { isValid: false };
  if (/\s/.test(t))                         return { isValid: false };
  if (!/^[A-Za-z&\-./]+$/.test(t))         return { isValid: false }; // only letters A-Z, &, -, ., /
  if (/^[&\-./]$/.test(t))                 return { isValid: false }; // reject single special char alone
  if (BLOCKED_TICKERS.has(t.toUpperCase())) return { isValid: false };
  console.log(`[VALIDATE] "${ticker}" — ALLOWED (pattern check passed)`);
  return { isValid: true };
}

const SERVER_INTEL_FALLBACK = {
  trending: [
    { ticker: "RELIANCE.NS", reason: "Major green energy capex expansion announced in recent reports." },
    { ticker: "HDFCBANK.NS", reason: "Strong growth guidance from management transcripts." }
  ],
  marketSentiment: "Market data temporarily unavailable. Please retry for live sentiment.",
  marketMoodScore: null,
  sources: [],
  snapshotTime: new Date().toISOString()
};
// ── In-memory report cache — keyed by "TICKER_mode", 30-minute TTL ────────
const reportCache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL_MS       = 30 * 60 * 1000;  // 30 min for reports
const PEER_CMP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;  // 24 hr for the peer-comparison table
const EXTRAS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;  // 24 hr for report extras (exec summary, signal, shareholding)

function getCached(key: string): any | null {
  const entry = reportCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) { reportCache.delete(key); return null; }
  return entry.data;
}

function setCached(key: string, data: any): void {
  reportCache.set(key, { data, timestamp: Date.now() });
}

// ── Nifty 50 static skip list — great Gemini grounding, Firecrawl returns nav ──
const NIFTY50_SKIP_SCRAPE = new Set([
  'RELIANCE','TCS','HDFCBANK','INFY','HINDUNILVR','ICICIBANK','KOTAKBANK',
  'AXISBANK','SBIN','BAJFINANCE','BHARTIARTL','ASIANPAINT','MARUTI',
  'TATAMOTORS','WIPRO','ULTRACEMCO','NESTLEIND','POWERGRID','NTPC','ONGC',
  'TITAN','SUNPHARMA','DRREDDY','DIVISLAB','CIPLA','BAJAJFINSV','TECHM',
  'HCLTECH','ADANIENT','ADANIPORTS','TATASTEEL','JSWSTEEL','HINDALCO',
  'COALINDIA','GRASIM','BRITANNIA','EICHERMOT','HEROMOTOCO','BAJAJ-AUTO',
  'M&M','LT','L&T','INDUSINDBK','HDFCLIFE','SBILIFE','BPCL','IOC',
  'TATACONSUM','APOLLOHOSP','VEDL'
]);

// ── Adaptive failure tracker for mid/small cap scrape skipping ───────────────
const scrapeFailureTracker = new Map<string, { failures: number; lastAttempt: number }>();
const runtimeSkipSet = new Set<string>();
const MAX_FAILURES_BEFORE_SKIP = 3;
const FAILURE_MEMORY_MS = 24 * 60 * 60 * 1000;
const dossierGenerationWindows = new Map<string, { count: number; startedAt: number }>();
const DOSSIER_RATE_WINDOW_MS = 10 * 60 * 1000;
const DOSSIER_RATE_LIMIT = 5;


async function startServer() {
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (req, res) => {
    res.json({
      status: "running",
      time: new Date().toISOString(),
      scraperConfigured: !!process.env.FIRECRAWL_API_KEY,
      genaiConfigured: !!process.env.GOOGLE_APPLICATION_CREDENTIALS,
      mailerConfigured: !!process.env.RESEND_API_KEY
    });
  });

  // The neutral path avoids browser privacy filters that block URLs containing
  // "tracker", while preserving the frozen cohort and cloud-backed update flow.
  app.get("/api/forward-validation", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const payload = await readCloudForwardValidation();
      res.json({ ...payload, deliverySource: "cloud" });
    } catch (error: any) {
      console.error("forward-validation cloud read failed; serving frozen safety copy:", error?.message || error);
      try {
        res.json({ ...readFrozenForwardValidation(), deliverySource: "frozen-fallback" });
      } catch {
        res.status(503).json({ error: "Forward-validation data is temporarily unavailable" });
      }
    }
  });

  app.post("/api/explain-metric", async (req, res) => {
    try {
      const { ticker, metricName, metricValue, companyName } = req.body;
      if (!metricName) { res.status(400).json({ error: 'metricName required' }); return; }
      const ai = getGenAI();
      const prompt = `You are a plain-English financial educator for Indian retail investors. Explain what the following metric score means for ${companyName || ticker} specifically. Write 2-3 sentences maximum for someone with no financial background. Be specific to this company, not generic. Do not start with the metric name. Maximum 60 words.

Metric: ${metricName}
Score: ${metricValue}
Company: ${companyName || ticker}`;

      const result = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: { maxOutputTokens: 800 }
      });
      const explanation = (result.text || "").trim();
      res.json({ explanation });
    } catch (err: any) {
      console.error("explain-metric error:", err);
      res.status(500).json({ explanation: "Unable to generate explanation at this time." });
    }
  });

  app.post("/api/explain-metric", async (req, res) => {
    try {
      const { ticker, metricName, metricValue, companyName } = req.body;
      if (!metricName) { res.status(400).json({ error: 'metricName required' }); return; }
      const ai = getGenAI();
      const prompt = `You are a plain-English financial educator for Indian retail investors. Explain what the following metric score means for ${companyName || ticker} specifically. Write 2-3 sentences maximum for someone with no financial background. Be specific to this company. Do not start with the metric name. Maximum 60 words.

Metric: ${metricName}
Score: ${metricValue}
Company: ${companyName || ticker}`;
      const result = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: { maxOutputTokens: 800 }
      });
      const explanation = (result.text || "").trim();
      res.json({ explanation });
    } catch (err: any) {
      console.error("explain-metric error:", err);
      res.status(500).json({ explanation: "Unable to generate explanation at this time." });
    }
  });

  app.post("/api/explain-metric", async (req, res) => {
    try {
      const { ticker, metricName, metricValue, companyName } = req.body;
      if (!metricName) { res.status(400).json({ error: 'metricName required' }); return; }
      const ai = getGenAI();
      const prompt = `You are a plain-English financial educator for Indian retail investors. Explain what the following metric score means for ${companyName || ticker} specifically. Write 2-3 sentences maximum for someone with no financial background. Be specific to this company. Do not start with the metric name. Maximum 60 words.

Metric: ${metricName}
Score: ${metricValue}
Company: ${companyName || ticker}`;
      const result = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: { maxOutputTokens: 800 }
      });
      const explanation = (result.text || "").trim();
      res.json({ explanation });
    } catch (err: any) {
      console.error("explain-metric error:", err);
      res.status(500).json({ explanation: "Unable to generate explanation at this time." });
    }
  });

  app.post("/api/pipeline/scrape", async (req, res) => {
    const { url, ticker, mode } = req.body;
    const scraper = getFirecrawl();
    if (!scraper) return res.status(500).json({ error: "Scraper offline" });

    const cleanTicker = ticker ? ticker.toUpperCase().replace(".NS", "").replace(".BO", "").trim() : "";

    // Validation (skip for URL-based scrapes)
    if (ticker && !url) {
      const validation = validateTicker(cleanTicker);
      if (!validation.isValid) {
        return res.status(422).json({
          error: "TICKER_NOT_FOUND",
          message: `'${cleanTicker}' does not appear to be a valid stock ticker format. Please enter a valid NSE or BSE stock symbol such as RELIANCE, TCS, M&M or L&T.`
        });
      }
    }

    // Layer 1: Static Nifty50 skip — Firecrawl returns nav content for these
    if (cleanTicker && !url && NIFTY50_SKIP_SCRAPE.has(cleanTicker)) {
      console.log(`[SCRAPE] Skipping Nifty50 ticker ${cleanTicker} - going straight to Gemini grounding`);
      return res.json({ scrapedMarkdown: "Large-cap skip — Gemini grounding is the primary source.", sourceUrl: "", searchMode: true });
    }

    // Layer 2: Adaptive skip — tickers with 3 consecutive scrape failures in 24h
    if (cleanTicker && !url && runtimeSkipSet.has(cleanTicker)) {
      const entry = scrapeFailureTracker.get(cleanTicker);
      if (entry && (Date.now() - entry.lastAttempt) < FAILURE_MEMORY_MS) {
        console.log(`[SCRAPE] Skipping ${cleanTicker} after ${MAX_FAILURES_BEFORE_SKIP} consecutive failures - using Gemini grounding`);
        return res.json({ scrapedMarkdown: "Scrape skip after repeated failures — Gemini grounding is primary.", sourceUrl: "", searchMode: true });
      }
      // Reset after 24h
      runtimeSkipSet.delete(cleanTicker);
      scrapeFailureTracker.delete(cleanTicker);
    }

    const prevFailures = scrapeFailureTracker.get(cleanTicker)?.failures || 0;
    if (cleanTicker && !url) {
      console.log(`[SCRAPE] Attempting scrape for ${cleanTicker} (${prevFailures} previous failures)`);
    }

    try {
      let finalUrl = url;
      if (!finalUrl && ticker) {
        // Normalise special characters in the search query ticker for all modes
        const sqTicker = searchQueryTicker(ticker);
        // Mode-specific search queries to target the right content for every report type
        let searchQuery: string;
        if (mode === 'earnings') {
          searchQuery = `${sqTicker} India concall transcript quarterly earnings results management commentary analyst questions`;
        } else if (mode === 'move') {
          searchQuery = `${sqTicker} India stock price movement today news catalyst reason`;
        } else if (mode === 'filings' || mode === 'research') {
          searchQuery = `${sqTicker} India SEBI filing corporate announcement investor presentation annual report`;
        } else {
          searchQuery = `${sqTicker} India stock fundamental analysis quarterly results annual report revenue profit`;
        }
        const searchRes: any = await scraper.search(searchQuery, { limit: 1 });
        finalUrl = searchRes?.web?.[0]?.url || searchRes?.news?.[0]?.url;
      }
      const SCRAPE_FALLBACK = "Direct context unavailable — proceeding with Gemini search grounding";
      let scrapedMarkdown = SCRAPE_FALLBACK;
      if (finalUrl) {
        const scrapeResult = await scraper.scrape(finalUrl, { formats: ['markdown'], onlyMainContent: true });
        const rawContent = scrapeResult?.markdown || (typeof scrapeResult === 'string' ? scrapeResult : "");
        if (isScrapedContentUsable(rawContent)) {
          scrapedMarkdown = rawContent;
          console.log(`[SCRAPE] ${cleanTicker} scrape succeeded and passed content check (${rawContent.length} chars)`);
          // Reset failure count on success
          if (cleanTicker) scrapeFailureTracker.set(cleanTicker, { failures: 0, lastAttempt: Date.now() });
        } else {
          const prev = scrapeFailureTracker.get(cleanTicker) || { failures: 0, lastAttempt: 0 };
          const newFailures = prev.failures + 1;
          if (cleanTicker) scrapeFailureTracker.set(cleanTicker, { failures: newFailures, lastAttempt: Date.now() });
          console.log(`[SCRAPE] ${cleanTicker} scrape failed content check (failure ${newFailures}/${MAX_FAILURES_BEFORE_SKIP})`);
          if (newFailures >= MAX_FAILURES_BEFORE_SKIP && cleanTicker) {
            runtimeSkipSet.add(cleanTicker);
            console.log(`[SCRAPE] Skipping ${cleanTicker} after ${MAX_FAILURES_BEFORE_SKIP} consecutive failures - using Gemini grounding`);
          }
        }
      }
      res.json({ scrapedMarkdown, ticker, sourceUrl: finalUrl });
    } catch (error: any) {
      res.status(500).json({ error: "Scraping failed", detail: error.message });
    }
  });

  app.get("/api/market-intel", async (req, res) => {
    const ai = getGenAI();
    try {
      // Stage 1: Search grounding (cannot combine with JSON schema)
      const searchResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: "Identify top 5 trending Indian stocks on NSE today. For each, provide the NSE ticker symbol and a one-sentence reason for the trend." }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 }
      });
      const rawText = searchResult.text || "";

      // Stage 2: JSON structuring (no search tool)
      const structResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: `Structure this market intelligence into the required JSON format:\n\n${rawText}` }] }],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 8192,
          responseSchema: {
            type: "OBJECT",
            properties: {
              trending: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    ticker: { type: "STRING" },
                    reason: { type: "STRING" }
                  },
                  required: ["ticker", "reason"]
                }
              },
              marketSentiment: { type: "STRING" },
              marketMoodScore: { type: "NUMBER" }
            },
            required: ["trending", "marketSentiment", "marketMoodScore"]
          }
        }
      });
      res.json(JSON.parse(sanitizeGroundingJson(structResult.text || "")));
    } catch (error: any) {
      res.json(SERVER_INTEL_FALLBACK);
    }
  });

  // Resolve a free-text search term to ONE canonical NSE company (largest-cap match)
  // plus any other matches. The client calls this BEFORE generating a report so the
  // report and the price both use the same resolved symbol.
  // Lightweight typeahead for the search box. Pure local string search over the Nifty 500
  // list — no AI, no report generation, sub-millisecond. Returns up to 12 { symbol, name }.
  app.get("/api/companies/search", (req, res) => {
    const q = String(req.query.q || "");
    res.json({ results: searchCompanies(q) });
  });

  app.post("/api/pipeline/resolve", async (req, res) => {
    const { ticker } = req.body;
    if (!ticker) return res.status(400).json({ error: "Missing ticker" });
    try {
      res.json(await resolveCompany(ticker));
    } catch (e: any) {
      const clean = String(ticker).toUpperCase().replace(".NS", "").replace(".BO", "").trim();
      res.json({ query: clean, resolvedSymbol: clean, companyName: clean, exchange: "NSE", ambiguous: false, candidates: [] });
    }
  });

  app.post("/api/pipeline/price", async (req, res) => {
    const { ticker } = req.body;
    if (!ticker) return res.status(400).json({ error: "Invalid context setup" });
    // Use cleaned ticker so special chars (& - .) don't break the lookup
    const cleanTicker = ticker.toUpperCase().replace(".NS", "").replace(".BO", "").trim();

    // Fetch a VERIFIED quote from Yahoo Finance for a base symbol. Tries NSE (.NS)
    // first, then BSE (.BO). Returns null when Yahoo has no data for that symbol so
    // the caller can decide what to do — we never invent a number.
    // Yahoo returns the actual last traded price plus the timestamp it was recorded
    // (regularMarketTime); the NSE/BSE feed is delayed (typically up to ~15 min).
    const yahooQuote = async (baseSymbol: string) => {
      for (const suffix of [".NS", ".BO"]) {
        try {
          const sym = baseSymbol + suffix;
          const r = await fetch(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=1d`,
            { headers: { "User-Agent": "Mozilla/5.0 (compatible; EquityAI/1.0)" } }
          );
          if (!r.ok) continue;
          const j: any = await r.json();
          const meta = j?.chart?.result?.[0]?.meta;
          const price = meta?.regularMarketPrice;
          if (typeof price === "number" && price > 0) {
            const prevClose = typeof meta.chartPreviousClose === "number" ? meta.chartPreviousClose : null;
            const change = prevClose !== null ? Math.round((price - prevClose) * 100) / 100 : null;
            const percentChange = (prevClose && change !== null) ? Math.round((change / prevClose) * 10000) / 100 : null;
            const asOf = meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null;
            // 52-week range comes free in the same Yahoo chart meta — surface it so the
            // frontend can render the 52-week position indicator without a second call.
            const w52High = typeof meta.fiftyTwoWeekHigh === "number" ? meta.fiftyTwoWeekHigh : null;
            const w52Low = typeof meta.fiftyTwoWeekLow === "number" ? meta.fiftyTwoWeekLow : null;
            return {
              ticker: cleanTicker,
              resolvedSymbol: meta.symbol || sym,
              price, change, percentChange, asOf,
              fiftyTwoWeekHigh: w52High,
              fiftyTwoWeekLow: w52Low,
              exchange: meta.fullExchangeName || (suffix === ".NS" ? "NSE" : "BSE"),
              source: "yahoo",
              delayed: true
            };
          }
        } catch { /* try next suffix */ }
      }
      return null;
    };

    // 1. Direct attempt with the symbol as typed (works for RBLBANK, TCS, INFY, …).
    let quote = await yahooQuote(cleanTicker);

    // 2. The typed name often differs from the NSE *trading symbol*
    //    (e.g. "NALCO" → "NATIONALUM", "INFOSYS" → "INFY"). When the direct lookup
    //    fails, use Gemini ONLY to map name → exact symbol, then verify that symbol
    //    on Yahoo. We use AI for what it is reliable at (the mapping) and never for
    //    the price itself.
    if (!quote) {
      try {
        const ai = getGenAI();
        const resolveRes = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: [{ role: 'user', parts: [{ text: `What is the exact NSE (India) trading symbol for the company commonly known as "${cleanTicker}"? Reply with ONLY the ticker symbol in uppercase — no exchange suffix, no punctuation, no extra words. For example, for "Nalco" reply NATIONALUM; for "Infosys" reply INFY.` }] }],
          config: { maxOutputTokens: 512 }
        });
        const resolved = (resolveRes.text || "").trim().toUpperCase().replace(/[^A-Z0-9&-]/g, "");
        if (resolved && resolved !== cleanTicker) {
          quote = await yahooQuote(resolved);
        }
      } catch { /* resolution unavailable — fall through to unavailable */ }
    }

    // 3. Return the verified quote, or an explicit "unavailable" so the UI hides the
    //    price entirely. We deliberately do NOT fall back to an AI-guessed number —
    //    a missing price is far less harmful than a wrong one labelled as current.
    if (quote) return res.json(quote);
    return res.json({ ticker: cleanTicker, price: null, change: null, percentChange: null, asOf: null, source: null, unavailable: true });
  });

  app.post("/api/bms/market-context", async (req, res) => {
    const { ticker } = req.body;
    if (!ticker) return res.status(400).json({ error: "Missing ticker" });

    const cleanTicker = String(ticker)
      .toUpperCase()
      .replace(".NS", "")
      .replace(".BO", "")
      .trim();

    const fetchHistory = async (symbol: string) => {
      const r = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1y`,
        { headers: { "User-Agent": "Mozilla/5.0 (compatible; EquityAI/1.0)" } }
      );

      if (!r.ok) return null;

      const j: any = await r.json();
      const result = j?.chart?.result?.[0];
      if (!result) return null;

      const timestamps: number[] = result?.timestamp || [];
      const closesRaw: any[] = result?.indicators?.quote?.[0]?.close || [];

      const points = timestamps
        .map((ts: number, i: number) => ({
          ts,
          close: closesRaw[i]
        }))
        .filter(
          (p: any) =>
            typeof p.ts === "number" &&
            typeof p.close === "number" &&
            p.close > 0
        );

      if (!points.length) return null;

      const meta = result.meta || {};
      const current =
        typeof meta.regularMarketPrice === "number" && meta.regularMarketPrice > 0
          ? meta.regularMarketPrice
          : points[points.length - 1].close;

      return {
        current,
        points,
        asOf: meta.regularMarketTime
          ? new Date(meta.regularMarketTime * 1000).toISOString()
          : null
      };
    };

    const returnForDays = (
      history: { current: number; points: Array<{ ts: number; close: number }> },
      days: number
    ) => {
      const targetTs = Date.now() / 1000 - days * 24 * 60 * 60;

      let candidate = history.points[0];

      for (const p of history.points) {
        if (p.ts <= targetTs) {
          candidate = p;
        } else {
          break;
        }
      }

      if (!candidate?.close || candidate.close <= 0) return null;

      return Math.round(
        ((history.current - candidate.close) / candidate.close) * 1000
      ) / 10;
    };

    try {
      let stockHistory = await fetchHistory(`${cleanTicker}.NS`);

      if (!stockHistory) {
        stockHistory = await fetchHistory(`${cleanTicker}.BO`);
      }

      const niftyHistory = await fetchHistory("^NSEI");

      if (!stockHistory) {
        return res.json({
          ticker: cleanTicker,
          unavailable: true,
          source: "yahoo"
        });
      }

      const periods = {
        oneMonth: 30,
        threeMonth: 91,
        sixMonth: 182,
        twelveMonth: 365
      };

      const buildPeriod = (days: number) => {
        const stockReturn = returnForDays(stockHistory!, days);
        const niftyReturn = niftyHistory
          ? returnForDays(niftyHistory, days)
          : null;

        const relativeReturn =
          stockReturn !== null && niftyReturn !== null
            ? Math.round((stockReturn - niftyReturn) * 10) / 10
            : null;

        return {
          stockReturn,
          niftyReturn,
          relativeReturn
        };
      };

      return res.json({
        ticker: cleanTicker,
        price: Math.round(stockHistory.current * 100) / 100,
        asOf: stockHistory.asOf,
        priceHistory: stockHistory.points
          .filter((_, index, points) => index % Math.max(1, Math.ceil(points.length / 52)) === 0 || index === points.length - 1)
          .map(point => ({ date: new Date(point.ts * 1000).toISOString().slice(0, 10), close: Math.round(point.close * 100) / 100 })),
        periods: {
          oneMonth: buildPeriod(periods.oneMonth),
          threeMonth: buildPeriod(periods.threeMonth),
          sixMonth: buildPeriod(periods.sixMonth),
          twelveMonth: buildPeriod(periods.twelveMonth)
        },
        source: "yahoo",
        delayed: true
      });
    } catch (error: any) {
      console.error(
        `[bms/market-context/${cleanTicker}]`,
        error?.message || error
      );

      return res.json({
        ticker: cleanTicker,
        unavailable: true,
        source: "yahoo"
      });
    }
  });

  app.post("/api/pipeline/analyze", async (req, res) => {
    const { ticker, context, mode } = req.body;
    const ai = getGenAI();

    const cleanTicker = ticker ? ticker.toUpperCase().replace(".NS", "").replace(".BO", "").trim() : "UNKNOWN";
    console.log(`[ANALYZE] Running Mode-Isolated Production Pipeline for: ${cleanTicker} | Target Mode: ${mode}`);

    // Step 0: Ticker validation — skipped for filings mode (has its own scraping logic)
    if (mode !== 'filings') {
      const validation = validateTicker(cleanTicker);
      if (!validation.isValid) {
        return res.status(422).json({
          error: "TICKER_NOT_FOUND",
          message: `'${cleanTicker}' does not appear to be a valid stock ticker format. Please enter a valid NSE or BSE stock symbol such as RELIANCE, TCS, M&M or L&T.`
        });
      }
    }

    try {
      const todayStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
      // FIX 4: normalised ticker for Gemini search prompts — & → "and", - → space.
      // cleanTicker is still used in Stage 2 formatting and in the final report display.
      const searchTicker = searchQueryTicker(cleanTicker);

      // Prepend analyst preamble to every mode's prompt — enforces original analytical writing
      const preamble = buildAnalystPreamble(cleanTicker);

      let modePromptBody = "";
      let modelReportDescription = "";

      if (mode === 'research' || mode === 'filings') {
        modePromptBody = `Perform an EXHAUSTIVE, UNTRUNCATED AUDIT AND COMPLIANCE DISCLOSURE REPORT for the Indian stock ticker "${cleanTicker}" (search as "${searchTicker}") based on official SEBI filings and NSE announcements.
          Structure your response into these exact Markdown sections with extensive technical detail:
          # 📑 Corporate Governance & Audit Disclosures: ${cleanTicker}
          ## 1. SEBI CORPORATE FILINGS ACCOUNTABILITY
          Detailed audit of insider trading filings, SAST disclosures, and material board announcements over the past 6 months.
          ## 2. PROMOTER HOLDING & PLEDGING INTELLIGENCE
          Analyze exact promoter stakes, hidden risks, increases/decreases in pledged shares, or changes in institutional float.
          ## 3. RELATED PARTY TRANSACTIONS & CASH FLOW INTEGRITY
          Audit financial notes regarding material transactions with subsidiary partners, joint ventures, or promoter-owned firms.
          ## 4. REGULATORY FRICTION & COMPLIANCE ALERTS
          List any explicit SEBI warnings, tax notices, environmental clearance issues, or open legal friction items.
          ## 5. BOARD ALPHA & GOVERNANCE CONCLUSION
          Evaluate independent director stability, committee independence, audit rotations, and a final overall institutional governance grade.

          MANDATORY SCORECARD: At the very end of your report, after all 5 sections, output EXACTLY these 4 lines. Replace each X with a single integer from 1 to 10 — no other text on these lines:
          Transcript Transparency: X
          Disclosure Completeness: X
          Guidance Realism: X
          Governance Evidence: X`;
        modelReportDescription = "Exhaustive SEBI compliance audit and corporate disclosure report styled in Markdown.";
      } else if (mode === 'move') {
        modePromptBody = `Analyze immediate momentum, volume anomalies, structural price action breaks, block trades, and catalyst drivers causing recent market movements for ${cleanTicker} (search as "${searchTicker}" on NSE India).
          Provide an institutional write-up structured in Markdown explaining technical breakouts, underlying buy/sell flows, and short-term directional expectations.

          MANDATORY: At the very end of your report output these exact lines with integer scores 1-10, nothing else on those lines:
          Valuation Intelligence: [score 1-10 based on current valuation vs estimated fair value]
          Growth Momentum: [score 1-10 based on price and volume momentum strength]
          Quality & Moat: [score 1-10 based on business quality and competitive position]
          Execution Risk: [score 1-10 where 10 = very high risk, 1 = very low risk]
          Governance Alpha: [score 1-10 based on management credibility and capital allocation]`;
        modelReportDescription = "Price action momentum breakdown report styled in clean Markdown formatting.";
      } else if (mode === 'earnings') {
        modePromptBody = `Analyse the most recent earnings call transcript and quarterly results for ${cleanTicker} (search as "${searchTicker}") — listed on NSE India. Search specifically for their concall transcript, management commentary, quarterly revenue, profit, EBITDA, guidance and analyst questions. Focus entirely on this specific company's earnings data.

          Act as an Earnings Doctor. Structure your report in clean Markdown:

          ## QUARTERLY EARNINGS SNAPSHOT
          Latest quarterly revenue, net profit, EBITDA, and EPS with YoY and QoQ comparisons.

          ## MANAGEMENT COMMENTARY
          Key statements from the CEO/CFO in the most recent earnings concall about growth outlook and strategy.

          ## ANALYST Q&A INSIGHTS
          Important analyst questions and management responses from the concall transcript.

          ## FORWARD GUIDANCE
          Revenue and margin guidance provided by management for upcoming quarters.

          ## EARNINGS VERDICT
          Overall assessment of earnings quality, beat/miss vs estimates, and near-term catalysts.

          MANDATORY: At the very end of your report output these exact lines with integer scores 1-10, nothing else on those lines:
          Valuation Intelligence: [score 1-10 based on current valuation vs earnings power]
          Growth Momentum: [score 1-10 based on revenue and earnings growth trajectory]
          Quality & Moat: [score 1-10 based on margin quality and competitive durability]
          Execution Risk: [score 1-10 where 10 = very high risk, 1 = very low risk]
          Governance Alpha: [score 1-10 based on management execution and guidance reliability]`;
        modelReportDescription = "Earnings call transcript analysis and quarterly results diagnosis styled in clean Markdown.";
      } else {
        modePromptBody = `Generate a comprehensive deep-dive investment research report for the Indian stock "${cleanTicker}" (search as "${searchTicker}") listed on NSE/BSE.
          Structure the report in clean Markdown with these exact section headers:

          ## THE BULL CASE
          Detailed bull thesis: revenue growth drivers, competitive moat, management quality, valuation upside, and catalyst timeline.

          ## THE CONTRARIAN BEAR CASE
          A rigorous, equal-weight stress-test of the thesis — match the Bull Case in depth and word count. Cover governance red flags, promoter pledging, auditor qualifications, related-party transactions, debt trajectory and any SEBI/exchange actions where they exist, plus valuation and execution risk and the scenarios where the thesis fails. Include a "Key Risks" list of at least 3 specific, data-grounded, company-specific risks (not generic ones).

          ## INSTITUTIONAL CONVICTION METRICS
          Score-driven summary of valuation, growth, moat, and governance factors.

          ## EARNINGS & CATALYSTS
          Latest quarterly performance, management guidance, and upcoming catalysts.

          ## EXTERNAL ANALYST VIEWS
          Include only traceable, published third-party analyst targets or recommendations. Each individual view must name the brokerage or analyst, state the publication date, preserve the original recommendation wording, give the target price when published, and include a direct http(s) source URL on the same row. Do not calculate an AlphaSynth target, consensus target, entry zone, exit point, upside, downside, or stop loss. Do not use an anonymous or unattributed target. If no qualifying view is available, write exactly: "No traceable external analyst target or recommendation was available in the retrieved evidence. AlphaSynth has not estimated one."

          MANDATORY: At the very end of your report output these exact lines with integer scores 1-10, nothing else on those lines:
          Valuation Intelligence: [score 1-10 based on current valuation vs intrinsic value]
          Growth Momentum: [score 1-10 based on revenue and earnings growth trajectory]
          Quality & Moat: [score 1-10 based on competitive advantage and business quality]
          Execution Risk: [score 1-10 where 10 = very high risk, 1 = very low risk]
          Governance Alpha: [score 1-10 based on management quality and capital allocation]`;
        modelReportDescription = "Comprehensive institutional equity deep-dive report with bull/bear cases styled in Markdown.";
      }

      const dynamicTaskPrompt = preamble + modePromptBody;

      const universalFocusInstruction = `\n\nFocus exclusively on company specific financial data for ${cleanTicker} listed on NSE India. Do not summarise generic market data, NSE website information, or navigation content. Search for this specific company's financial results, management commentary and business performance only.`;

      // Stage 1: Search Grounding — builds the raw grounded data corpus
      const searchPrompt = (mode === 'filings' || mode === 'research')
        ? `${dynamicTaskPrompt}${universalFocusInstruction}\n\nProcessing Date is ${todayStr}.`
        : `${dynamicTaskPrompt}${universalFocusInstruction}\n\nAlso identify 3 primary sector competitors and find current precise values for their PE Ratio, ROCE %, Operating Margin %, and Debt to Equity. Processing Date is ${todayStr}.`;

      const searchResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: searchPrompt }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 }
      });

      const rawGroundedMetrics = searchResponse.text || "";
      console.log(`[ANALYZE] Stage 1 grounding: ${rawGroundedMetrics.length} chars`);

      // Filter scraped context — reject nav/non-financial content universally
      const safeContext = isScrapedContentUsable(context || "") ? context : "";
      const contextBlock = safeContext
        ? `${SCRAPED_CONTEXT_WARNING}${safeContext}`
        : "No usable scraped context — rely on grounded data above only.";

      // Reusable schema for JSON structured response
      const reportSchema = {
        type: "OBJECT",
        properties: {
          report: { type: "STRING", description: modelReportDescription },
          benchmarking: {
            type: "ARRAY",
            description: "Sector peer benchmark numeric data for front-end charts.",
            items: {
              type: "OBJECT",
              properties: {
                metric: { type: "STRING", description: "Financial KPI Name (PE Ratio, ROCE %, Operating Margin %, Debt to Equity)" },
                targetValue: { type: "NUMBER" },
                industryAverage: { type: "NUMBER" }
              },
              required: ["metric", "targetValue", "industryAverage"]
            }
          }
        },
        required: ["report", "benchmarking"]
      };

      // Stage 2: JSON Structuring — enforces original analytical writing, not scraped content summary
      const isFilingsMode = mode === 'filings' || mode === 'research';
      // FIX 5 & 6: Mandatory section structure to prevent incomplete reports
      const mandatoryStructure = isFilingsMode
        ? `\n\nComplete ALL of these sections:\n1. Corporate Governance Overview\n2. Recent SEBI Disclosures and Filings\n3. Management Commentary and Guidance\n4. Disclosure Scorecard Assessment\n5. Red Flags or Concerns if any\n6. Overall Transparency Rating`
        : mode === 'deep_dive'
        ? `\n\nStructure your report with these mandatory sections and complete ALL of them even if briefly:\n1. Executive Summary\n2. Financial Performance\n3. Bull Case\n4. Bear Case with company-specific risks\n5. Research Conclusion\n6. External Analyst Views, subject to the attribution rules above\nDo not issue an AlphaSynth buy, sell, hold, entry, exit, target-price or stop-loss instruction.`
        : `\n\nStructure your report with these mandatory sections and complete ALL of them even if briefly:\n1. Executive Summary (2-3 paragraphs)\n2. Financial Performance (key metrics and trends)\n3. Bull Case (investment thesis)\n4. Bear Case (key risks)\n5. Investment Recommendation (clear conclusion)\nIf you are running low on available response length, condense each section but do not omit any section entirely.`;
      // FIX 4: Limit context to 5000 chars to leave room for output tokens
      const trimmedGrounded = rawGroundedMetrics.substring(0, 5000);
      const trimmedContext = contextBlock.substring(0, 5000);
      const formattingPrompt = isFilingsMode
        ? `${dynamicTaskPrompt}${mandatoryStructure}\n\nUsing the grounded data below, write the complete Markdown report. Every section must be fully written with original analysis.\n\nGrounded Data Corpus:\n---\n${trimmedGrounded}\n---\nBackground Context (reference only — do not reproduce):\n---\n${trimmedContext}\n---`
        : `${dynamicTaskPrompt}${mandatoryStructure}\n\nUsing the grounded data below:
        1. Write the complete original research report in the "report" field — comprehensive, analytical, never cut off.
        2. Extract PE Ratio, ROCE %, Operating Margin %, Debt to Equity for ${cleanTicker} vs peer average in "benchmarking".

        Grounded Data Corpus:
        ---
        ${trimmedGrounded}
        ---
        Background Context (reference only — do not reproduce):
        ---
        ${trimmedContext}
        ---`;

      const structuredResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: formattingPrompt }] }],
        config: { responseMimeType: "application/json", maxOutputTokens: 65536, responseSchema: reportSchema }
      });

      const finishReason = structuredResponse.candidates?.[0]?.finishReason;
      console.log(`[ANALYZE] Stage 2 response: ${(structuredResponse.text || "").length} chars | finishReason: ${finishReason}`);
      const parsedPayload = JSON.parse(sanitizeGroundingJson(structuredResponse.text || ""));

      // Normalise benchmarking numbers
      if (parsedPayload && Array.isArray(parsedPayload.benchmarking)) {
        parsedPayload.benchmarking = parsedPayload.benchmarking.map((b: any) => {
          const targetVal = typeof b.targetValue === 'string' ? parseFloat(b.targetValue.replace(/[^\d.-]/g, '')) : b.targetValue;
          const industryAvg = typeof b.industryAverage === 'string' ? parseFloat(b.industryAverage.replace(/[^\d.-]/g, '')) : b.industryAverage;
          return {
            metric: String(b.metric || "Metric"),
            targetValue: isNaN(targetVal) || targetVal === null ? 0 : Number(targetVal),
            industryAverage: isNaN(industryAvg) || industryAvg === null ? 0 : Number(industryAvg)
          };
        });
      }

      let reportText = parsedPayload.report || "";
      let validation = isReportValid(reportText);

      // Attempt 1: report failed — regenerate with empty context (no scraped noise)
      if (!validation.valid) {
        console.log(`[ANALYZE] Report validation failed (${validation.reason}) — Attempt 1: regenerating without scraped context`);
        const retryPrompt = `${dynamicTaskPrompt}${universalFocusInstruction}\n\nGrounded Data only (no scraped context):\n---\n${rawGroundedMetrics}\n---`;
        try {
          const retryRes = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{ role: 'user', parts: [{ text: retryPrompt }] }],
            config: { responseMimeType: "application/json", maxOutputTokens: 65536, responseSchema: reportSchema }
          });
          const retryPayload = JSON.parse(sanitizeGroundingJson(retryRes.text || ""));
          if (retryPayload.report) {
            reportText = retryPayload.report;
            if (Array.isArray(retryPayload.benchmarking) && retryPayload.benchmarking.length) {
              parsedPayload.benchmarking = retryPayload.benchmarking;
            }
          }
        } catch { /* keep previous text if JSON parse fails */ }
        validation = isReportValid(reportText);
      }

      // Attempt 2: pure Gemini search grounding, zero scraped context
      if (!validation.valid) {
        console.log(`[ANALYZE] Report still invalid (${validation.reason}) — Attempt 2: pure Gemini grounding fallback`);
        const fallbackGroundingPrompt = mode === 'deep_dive'
          ? `Generate a comprehensive institutional equity research report for ${cleanTicker} listed on NSE India. Include company overview, recent financial performance, quarterly results, management quality, an equal-weight bull and bear case, company-specific risks, valuation context and a research conclusion. Do not issue an AlphaSynth investment recommendation or calculate an entry, exit, target price, upside, downside or stop loss. Include an External Analyst Views section only for published third-party views where every row names the analyst or brokerage, publication date and direct http(s) source URL. Processing Date: ${todayStr}.`
          : `Generate a comprehensive institutional equity research report for ${cleanTicker} listed on NSE India. Include: company overview, recent financial performance, quarterly results analysis, management quality assessment, bull case, bear case, key risks, valuation and investment recommendation. Use your search grounding to find the most current data available. Processing Date: ${todayStr}.`;
        try {
          const fallbackSearch = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{ role: 'user', parts: [{ text: fallbackGroundingPrompt }] }],
            config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 }
          });
          const fallbackGrounded = fallbackSearch.text || "";
          const fallbackStructPrompt = `${dynamicTaskPrompt}\n\nGrounded Data:\n---\n${fallbackGrounded}\n---\nWrite the complete original research report using only this grounded data.`;
          const fallbackStructRes = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{ role: 'user', parts: [{ text: fallbackStructPrompt }] }],
            config: { responseMimeType: "application/json", maxOutputTokens: 65536, responseSchema: reportSchema }
          });
          const fallbackPayload = JSON.parse(sanitizeGroundingJson(fallbackStructRes.text || ""));
          if (fallbackPayload.report && fallbackPayload.report.length > 200) {
            reportText = fallbackPayload.report;
            if (Array.isArray(fallbackPayload.benchmarking) && fallbackPayload.benchmarking.length) {
              parsedPayload.benchmarking = fallbackPayload.benchmarking;
            }
          }
        } catch { /* keep whatever we have */ }
      }

      if (!reportText || reportText.length < 100) {
        reportText = `# Analysis Unavailable: ${cleanTicker}\n\nThe research pipeline was unable to generate a valid report for this ticker. Please retry — live grounding requires an active connection.`;
      }

      if (mode === 'deep_dive') reportText = enforceDeepDiveInvestmentBoundary(reportText);
      const confidence = assessConfidence(reportText);

      // ── Scorecard extraction for filings mode ──────────────────────────────
      // Parse the 4 governance scores from the report text using the flexible
      // multi-format regex. If any are still missing, make ONE small Gemini call
      // to extract them from the already-generated report (self-healing fallback).
      let scores: Record<string, number | null> | undefined;
      if (isFilingsMode) {
        scores = {
          transparency: parseFilingsScore(reportText, 'Transcript Transparency'),
          completeness: parseFilingsScore(reportText, 'Disclosure Completeness'),
          conservatism: parseFilingsScore(reportText, 'Guidance Realism') ?? parseFilingsScore(reportText, 'Guideline Conservatism'),
          governance:   parseFilingsScore(reportText, 'Governance Evidence') ?? parseFilingsScore(reportText, 'Governance Cleanliness'),
        };
        const anyMissing = Object.values(scores).some(v => v === null);
        if (anyMissing) {
          console.log(`[ANALYZE/SCORES] Flexible parse incomplete for ${cleanTicker} — triggering self-healing score extraction`);
          try {
            const scorePrompt = `You are analysing this filings report for ${cleanTicker}. Based on the content of the report below, assign a score from 1 to 10 for each governance metric.

Report:
---
${reportText.substring(0, 8000)}
---

Output ONLY these 4 lines, replacing X with a single integer 1-10. No other text:
Transcript Transparency: X
Disclosure Completeness: X
Guidance Realism: X
Governance Evidence: X`;
            const scoreRes = await ai.models.generateContent({
              model: "gemini-2.5-flash",
              contents: [{ role: 'user', parts: [{ text: scorePrompt }] }],
              config: { maxOutputTokens: 128 }
            });
            const scoreText = scoreRes.text || "";
            console.log(`[ANALYZE/SCORES] Fallback response for ${cleanTicker}: ${scoreText.trim()}`);
            // Fill only values still null
            if (scores.transparency === null) scores.transparency = parseFilingsScore(scoreText, 'Transcript Transparency');
            if (scores.completeness === null) scores.completeness = parseFilingsScore(scoreText, 'Disclosure Completeness');
            if (scores.conservatism === null) scores.conservatism = parseFilingsScore(scoreText, 'Guidance Realism');
            if (scores.governance   === null) scores.governance   = parseFilingsScore(scoreText, 'Governance Evidence');
          } catch (scoreErr: any) {
            console.warn(`[ANALYZE/SCORES] Fallback extraction failed for ${cleanTicker}:`, scoreErr.message);
          }
        } else {
          console.log(`[ANALYZE/SCORES] All 4 scores parsed directly for ${cleanTicker}: T=${scores.transparency} C=${scores.completeness} Gc=${scores.conservatism} Go=${scores.governance}`);
        }
      }
      // ── end scorecard extraction ───────────────────────────────────────────

      console.log(`[ANALYZE] Analysis complete! report=${reportText.length} chars, confidence=${confidence}`);
      return res.json({
        report: repairMarkdownTables(reportText),
        benchmarking: parsedPayload.benchmarking || [],
        confidence,
        modelUsed: "gemini-2.5-flash",
        ...(scores !== undefined && { scores })
      });

    } catch (error: any) {
      console.warn(`[ANALYZE] Pipeline error:`, error.message);
      return res.json({
        report: `# Analysis Unavailable: ${cleanTicker}\n\nThe research pipeline encountered an error connecting to data sources. Please retry — live grounding requires an active connection.`,
        benchmarking: [],
        isFallback: true
      });
    }
  });
  app.post("/api/pipeline/analyze/stream", async (req, res) => {
    const { ticker, context, mode, bmsContext } = req.body;
    const ai = getGenAI();
    const cleanTicker = ticker ? ticker.toUpperCase().replace(".NS", "").replace(".BO", "").trim() : "UNKNOWN";
    console.log(`[ANALYZE/STREAM] Starting for: ${cleanTicker} | Mode: ${mode}`);

    // Step 0: Ticker validation before SSE headers are committed
    const validation = validateTicker(cleanTicker);
    if (!validation.isValid) {
      return res.status(422).json({
        error: "TICKER_NOT_FOUND",
        message: `'${cleanTicker}' does not appear to be a valid stock ticker format. Please enter a valid NSE or BSE stock symbol such as RELIANCE, TCS, M&M or L&T.`
      });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const send = (obj: object) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`);
    };

    // FIX 2: Keepalive ping every 15s to prevent connection drops
    const keepaliveTimer = setInterval(() => {
      if (!res.writableEnded) res.write(': keepalive\n\n');
    }, 15000);

    // FIX 2: 2-minute hard timeout for the entire stream
    const streamTimeoutTimer = setTimeout(() => {
      if (!res.writableEnded) {
        send({ type: 'error', message: 'Stream timed out after 2 minutes' });
        res.end();
      }
    }, 120000);

    try {
      // ── Cache check — strict ticker + mode validation on every hit ──────────
      const resolvedMode = mode || 'deep_dive';
      const cacheKey = `${cleanTicker}_${resolvedMode}`;

      // BMS-launched Deep Dives must run fresh so the current lifecycle
      // hypothesis is independently validated instead of being skipped by cache.
      const cached = bmsContext ? null : getCached(cacheKey);

      if (cached) {
        const tickerMatch = cached.ticker?.toUpperCase() === cleanTicker.toUpperCase();
        const modeMatch  = cached.mode === resolvedMode;
        if (!tickerMatch || !modeMatch) {
          console.warn(`[CACHE] MISMATCH — deleting bad entry for key ${cacheKey} (stored ticker=${cached.ticker} mode=${cached.mode})`);
          reportCache.delete(cacheKey);
        } else {
          console.log(`[CACHE] HIT — ${cacheKey} (ticker validated ✓)`);
          send({ type: 'replace', text: cached.report });
          if (cached.benchmarking) send({ type: 'benchmarking', data: cached.benchmarking });
          send({ type: 'done', confidence: cached.confidence, fromCache: true });
          res.end();
          return;
        }
      } else {
        console.log(`[CACHE] MISS — ${cacheKey}`);
      }

      const todayStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

      const streamSearchTicker = searchQueryTicker(cleanTicker);
      const streamPreamble = buildAnalystPreamble(cleanTicker);

      let streamModeBody = "";
      if (mode === 'research' || mode === 'filings') {
        streamModeBody = `Perform an EXHAUSTIVE, UNTRUNCATED AUDIT AND COMPLIANCE DISCLOSURE REPORT for the Indian stock ticker "${cleanTicker}" (search as "${streamSearchTicker}") based on official SEBI filings and NSE announcements.
          Structure your response into these exact Markdown sections with extensive technical detail:
          # 📑 Corporate Governance & Audit Disclosures: ${cleanTicker}
          ## 1. SEBI CORPORATE FILINGS ACCOUNTABILITY
          ## 2. PROMOTER HOLDING & PLEDGING INTELLIGENCE
          ## 3. RELATED PARTY TRANSACTIONS & CASH FLOW INTEGRITY
          ## 4. REGULATORY FRICTION & COMPLIANCE ALERTS
          ## 5. BOARD ALPHA & GOVERNANCE CONCLUSION

          MANDATORY SCORECARD at the very end (integers 1-10, no other text on these lines):
          Transcript Transparency: X
          Disclosure Completeness: X
          Guidance Realism: X
          Governance Evidence: X`;
      } else if (mode === 'move') {
        streamModeBody = `Analyze momentum, volume anomalies, price action breaks, block trades, and catalyst drivers causing recent market movements for ${cleanTicker} (search as "${streamSearchTicker}" on NSE India). Write an institutional Markdown report.

          MANDATORY scores at the very end (integers 1-10):
          Valuation Intelligence: [score]
          Growth Momentum: [score]
          Quality & Moat: [score]
          Execution Risk: [score]
          Governance Alpha: [score]`;
      } else if (mode === 'earnings') {
        streamModeBody = `Analyse the most recent earnings call transcript and quarterly results for ${cleanTicker} (search as "${streamSearchTicker}") — listed on NSE India. Act as an Earnings Doctor. Structure your report:

          ## QUARTERLY EARNINGS SNAPSHOT
          ## MANAGEMENT COMMENTARY
          ## ANALYST Q&A INSIGHTS
          ## FORWARD GUIDANCE
          ## EARNINGS VERDICT

          MANDATORY scores at the very end (integers 1-10):
          Valuation Intelligence: [score]
          Growth Momentum: [score]
          Quality & Moat: [score]
          Execution Risk: [score]
          Governance Alpha: [score]`;
      } else {
        streamModeBody = `Generate a comprehensive deep-dive investment research report for "${cleanTicker}" (search as "${streamSearchTicker}") listed on NSE/BSE. Structure:

          ## THE BULL CASE
          ## THE CONTRARIAN BEAR CASE
          (Equal weight and depth to the Bull Case — a rigorous stress-test covering governance red flags, promoter pledging, auditor qualifications, related-party transactions, debt trajectory and any SEBI/exchange actions where they exist. Include a "Key Risks" list of at least 3 specific, data-grounded, company-specific risks.)
          ## INSTITUTIONAL CONVICTION METRICS
          ## EARNINGS & CATALYSTS
          ## EXTERNAL ANALYST VIEWS
          Include only traceable, published third-party analyst targets or recommendations. Every row must name the brokerage or analyst, publication date, original recommendation wording and direct http(s) source URL. Do not calculate an AlphaSynth target, consensus target, entry zone, exit point, upside, downside or stop loss. If no qualifying view is available, state that no traceable external analyst view was available and that AlphaSynth has not estimated one.

          MANDATORY scores at the very end (integers 1-10):
          Valuation Intelligence: [score]
          Growth Momentum: [score]
          Quality & Moat: [score]
          Execution Risk: [score]
          Governance Alpha: [score]`;
      }

      const streamDynamicPrompt = streamPreamble + streamModeBody;
      const streamFocusInstruction = `\n\nFocus exclusively on company specific financial data for ${cleanTicker} listed on NSE India. Do not summarise generic market data, NSE website information, or navigation content. Search for this specific company's financial results, management commentary and business performance only.`;

      // Stage 1: Search grounding (non-streaming — grounding requires a complete round-trip)
      send({ type: 'stage', message: 'Grounding with live NSE/SEBI data...' });
      const streamSearchText = (mode === 'filings' || mode === 'research')
        ? `${streamDynamicPrompt}${streamFocusInstruction}\n\nProcessing Date is ${todayStr}.`
        : `${streamDynamicPrompt}${streamFocusInstruction}\n\nAlso identify 3 primary sector competitors and find current precise values for their PE Ratio, ROCE %, Operating Margin %, and Debt to Equity. Processing Date is ${todayStr}.`;
      const searchResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: streamSearchText }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 }
      });
      const rawGroundedMetrics = searchResponse.text || "";
      console.log(`[ANALYZE/STREAM] Stage 1 grounding: ${rawGroundedMetrics.length} chars`);

      // ── BMS independent validation ──────────────────────────────────────
      // Stage 1 evidence above was gathered BEFORE considering BMS.
      // BMS is therefore treated here as a hypothesis to test, not a conclusion.
      let bmsValidation: any = null;

      if (bmsContext && resolvedMode === 'deep_dive') {
        send({ type: 'stage', message: 'Validating Business Momentum signal...' });

        try {
          const bmsValidationPrompt = `Independently validate the deterministic Business Momentum Score (BMS) hypothesis for ${cleanTicker}.

The company evidence below was gathered independently before you were shown the BMS signal.

RULES:
- BMS is a hypothesis, not a conclusion. Do not automatically agree with it.
- BMS is a longitudinal fundamental-momentum assessment updated at a quarterly reporting checkpoint. It reflects the latest processed reporting period in the context of prior-quarter BMS trajectory, underlying fundamental evidence and persistence. Do NOT treat BMS as a single-date snapshot.
- The independent company evidence may overlap with the same reporting-period information used by BMS, or it may contain information from a later period.
- Do NOT describe evidence as "newer", "subsequent", "since the BMS", "after the BMS period", or equivalent unless the supplied evidence explicitly establishes that chronology.
- Judge whether the independently gathered business evidence supports the direction and lifecycle interpretation represented by BMS.
- A contradiction does not automatically mean the earlier BMS calculation was wrong. It means the independently gathered evidence available to this Deep Dive does not fully support that momentum interpretation.
- Explain the result in ordinary investor language. Avoid relying on unexplained numerical BMS values in the summary.
- Share-price movement and analyst target prices are NOT proof of business momentum.
- CONFIRMED: multiple meaningful pieces of business evidence support the claimed momentum.
- PARTIALLY_CONFIRMED: meaningful support exists, but important evidence is mixed or incomplete.
- TOO_EARLY: there is not yet enough independent evidence to validate the signal reliably.
- CONTRADICTED: meaningful business evidence conflicts with the BMS hypothesis.
- Be especially cautious with EMERGING signals based on limited evidence.
- For BUILDING/PERSISTENT signals, distinguish persistence from fresh acceleration.
- For fading signals, test whether previously positive momentum has genuinely deteriorated.
- Do not invent evidence that is absent from the supplied material.
- Keep summary under 80 words.
- supporting_evidence must be ONE concise sentence, maximum 60 words.
- challenging_evidence must be ONE concise sentence, maximum 60 words.
- what_to_watch must be ONE concise sentence, maximum 60 words.
- Output only the requested JSON object with no Markdown or commentary.

BMS HYPOTHESIS
Symbol: ${cleanTicker}
Period: ${bmsContext.period || 'Unknown'}
BMS: ${bmsContext.bms ?? 'Unknown'}
Previous BMS: ${bmsContext.previous_bms ?? 'Unknown'}
Earlier BMS: ${bmsContext.previous2_bms ?? 'Unknown'}
BMS Change: ${bmsContext.bms_change ?? 'Unknown'}
Lifecycle: ${bmsContext.lifecycle_stage || 'Unknown'}
Qualification: ${bmsContext.lifecycle_qualification || 'None'}
Evidence Count: ${bmsContext.evidence_count ?? 'Unknown'}
Earnings: ${bmsContext.earnings ?? 'Unknown'}
Economics: ${bmsContext.economics ?? 'Unknown'}
Execution: ${bmsContext.execution ?? 'Unknown'}
Balance Sheet: ${bmsContext.balance_sheet ?? 'Unknown'}
Management Delivery: ${bmsContext.management_delivery ?? 'Unknown'}
Fading Warning: ${bmsContext.fading_warning ?? false}

INDEPENDENT COMPANY EVIDENCE
---
${rawGroundedMetrics.substring(0, 7000)}
---

Return the independent BMS validation as JSON.`;

          const validationRes = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{
              role: 'user',
              parts: [{ text: bmsValidationPrompt }]
            }],
            config: {
              responseMimeType: "application/json",
              maxOutputTokens: 4096,
              responseSchema: {
                type: "OBJECT",
                properties: {
                  verdict: {
                    type: "STRING",
                    enum: [
                      "CONFIRMED",
                      "PARTIALLY_CONFIRMED",
                      "TOO_EARLY",
                      "CONTRADICTED"
                    ]
                  },
                  summary: { type: "STRING" },
                  supporting_evidence: { type: "STRING" },
                  challenging_evidence: { type: "STRING" },
                  what_to_watch: { type: "STRING" }
                },
                required: [
                  "verdict",
                  "summary",
                  "supporting_evidence",
                  "challenging_evidence",
                  "what_to_watch"
                ]
              }
            }
          });

          bmsValidation = JSON.parse(
            sanitizeGroundingJson(validationRes.text || "{}")
          );

          console.log(
            `[BMS/VALIDATION] ${cleanTicker}: ${bmsValidation?.verdict || 'UNKNOWN'}`
          );

          send({ type: 'bms_validation', data: bmsValidation });

        } catch (bmsErr: any) {
          console.warn(
            `[BMS/VALIDATION] Failed for ${cleanTicker}:`,
            bmsErr.message
          );
        }
      }

      // Filter scraped context — reject nav/non-financial content universally
      const streamSafeContext = isScrapedContentUsable(context || "") ? context : "";
      const streamContextBlock = streamSafeContext
        ? `${SCRAPED_CONTEXT_WARNING}${streamSafeContext}`
        : "No usable scraped context — rely on grounded data above only.";

      // Stage 2: Stream report as plain Markdown
      send({ type: 'stage', message: 'Streaming research report...' });
      // FIX 5 & 6: Mandatory section structure for streaming path
      const isStreamFilings = mode === 'filings' || mode === 'research';
      const streamMandatoryStructure = isStreamFilings
        ? `\n\nComplete ALL of these sections:\n1. Corporate Governance Overview\n2. Recent SEBI Disclosures and Filings\n3. Management Commentary and Guidance\n4. Disclosure Scorecard Assessment\n5. Red Flags or Concerns if any\n6. Overall Transparency Rating`
        : resolvedMode === 'deep_dive'
        ? `\n\nStructure your report with these mandatory sections and complete ALL of them even if briefly:\n1. Executive Summary\n2. Financial Performance\n3. Bull Case\n4. Bear Case with company-specific risks\n5. Research Conclusion\n6. External Analyst Views, subject to the attribution rules above\nDo not issue an AlphaSynth buy, sell, hold, entry, exit, target-price or stop-loss instruction.`
        : `\n\nStructure your report with these mandatory sections and complete ALL of them even if briefly:\n1. Executive Summary (2-3 paragraphs)\n2. Financial Performance (key metrics and trends)\n3. Bull Case (investment thesis)\n4. Bear Case (key risks)\n5. Investment Recommendation (clear conclusion)\nIf you are running low on available response length, condense each section but do not omit any section entirely.`;
      // FIX 4: Limit context to 5000 chars to leave room for output tokens
      const trimmedStreamGrounded = rawGroundedMetrics.substring(0, 5000);
      const trimmedStreamContext = streamContextBlock.substring(0, 5000);
      const reportStream = await ai.models.generateContentStream({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: `${streamDynamicPrompt}${streamFocusInstruction}${streamMandatoryStructure}\n\nDo NOT truncate any section. Write entirely in your own analytical voice.\n\nGrounded Data:\n---\n${trimmedStreamGrounded}\n---\nBackground Context (reference only — do not reproduce):\n---\n${trimmedStreamContext}\n---` }] }],
        config: { maxOutputTokens: 8192 }
      });

      let accumulatedReport = "";
      // FIX 2: Wrap loop to catch unexpected stream termination and attempt one retry
      try {
        for await (const chunk of reportStream) {
          const text = chunk.text || "";
          if (text) {
            accumulatedReport += text;
            send({ type: 'chunk', text });
          }
        }
      } catch (streamErr: any) {
        console.warn(`[ANALYZE/STREAM] Stream interrupted (${streamErr.message}) — attempting retry`);
        if (accumulatedReport.length < 500) {
          try {
            const retryRes = await ai.models.generateContent({
              model: "gemini-2.5-flash",
              contents: [{ role: 'user', parts: [{ text: `${streamDynamicPrompt}${streamFocusInstruction}${streamMandatoryStructure}\n\nGrounded Data:\n---\n${trimmedStreamGrounded}\n---\nBackground Context:\n---\n${trimmedStreamContext}\n---` }] }],
              config: { maxOutputTokens: 8192 }
            });
            const retryText = retryRes.text || "";
            if (retryText) {
              accumulatedReport = retryText;
              send({ type: 'replace', text: retryText });
            }
          } catch { /* keep whatever accumulated so far */ }
        }
      }
      console.log(`[ANALYZE/STREAM] Stream complete. Report: ${accumulatedReport.length} chars`);

      // FIX 3: Append truncation notice if report ends mid-sentence
      const reportTrimmed = accumulatedReport.trim();
      if (reportTrimmed.length > 100) {
        const lastChar = reportTrimmed.slice(-1);
        if (!['.', '!', '?', ')', ']', '"', "'", '`'].includes(lastChar)) {
          const truncationNotice = '\n\n*Note: Report was truncated due to length. The analysis above covers the most critical investment considerations.*';
          accumulatedReport += truncationNotice;
          send({ type: 'chunk', text: truncationNotice });
          console.log(`[ANALYZE/STREAM] Appended truncation notice (last char: '${lastChar}')`);
        }
      }

      // Post-stream validation — if report is bad, send a silent correction as a replacement chunk
      const streamValidation = isReportValid(accumulatedReport);
      if (!streamValidation.valid) {
        console.log(`[ANALYZE/STREAM] Report validation failed (${streamValidation.reason}) — sending corrected version`);
        send({ type: 'stage', message: 'Enhancing report quality...' });
        try {
          const correctionPrompt = `${streamDynamicPrompt}${streamFocusInstruction}${streamMandatoryStructure}\n\nGrounded Data only (no scraped context):\n---\n${trimmedStreamGrounded}\n---\nWrite the complete original research report.`;
          const corrRes = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{ role: 'user', parts: [{ text: correctionPrompt }] }],
            config: { maxOutputTokens: 8192 }
          });
          const correctedText = corrRes.text || "";
          if (isReportValid(correctedText).valid) {
            accumulatedReport = correctedText;
            send({ type: 'replace', text: correctedText });
          }
        } catch { /* keep original stream if correction fails */ }
      }

      if (resolvedMode === 'deep_dive') {
        const boundedReport = enforceDeepDiveInvestmentBoundary(accumulatedReport);
        if (boundedReport !== accumulatedReport) {
          accumulatedReport = boundedReport;
          send({ type: 'replace', text: boundedReport });
        }
      }

      // Stage 3: Benchmarking numbers
      let benchmarking: any[] = [];
      try {
        const benchResponse = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: [{ role: 'user', parts: [{ text: `From this data, extract PE Ratio, ROCE %, Operating Margin %, and Debt to Equity for ${cleanTicker} vs industry average as JSON:\n\n${rawGroundedMetrics.substring(0, 3000)}` }] }],
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: 1024,
            responseSchema: {
              type: "OBJECT",
              properties: {
                benchmarking: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      metric: { type: "STRING" },
                      targetValue: { type: "NUMBER" },
                      industryAverage: { type: "NUMBER" }
                    },
                    required: ["metric", "targetValue", "industryAverage"]
                  }
                }
              },
              required: ["benchmarking"]
            }
          }
        });
        const parsed = JSON.parse(sanitizeGroundingJson(benchResponse.text || "{}"));
        benchmarking = (parsed.benchmarking || []).map((b: any) => ({
          metric: String(b.metric || "Metric"),
          targetValue: isNaN(Number(b.targetValue)) ? 0 : Number(b.targetValue),
          industryAverage: isNaN(Number(b.industryAverage)) ? 0 : Number(b.industryAverage)
        }));
      } catch (benchErr: any) {
        console.warn(`[ANALYZE/STREAM] Benchmarking extraction failed:`, benchErr.message);
        benchmarking = [];
      }

      send({ type: 'benchmarking', data: benchmarking });
      const streamConfidence = assessConfidence(accumulatedReport);
      // ── Cache write — only after full stream completion, with ticker+mode stored for validation ──
      setCached(cacheKey, { ticker: cleanTicker, mode: resolvedMode, report: accumulatedReport, benchmarking, confidence: streamConfidence });
      console.log(`[CACHE] WRITTEN — ${cacheKey} (${accumulatedReport.length} chars)`);
      console.log(`[ANALYZE/STREAM] Complete. report=${accumulatedReport.length} chars, confidence=${streamConfidence}`);
      send({ type: 'done', confidence: streamConfidence });
      res.end();
    } catch (error: any) {
      console.error(`[ANALYZE/STREAM] Error:`, error.message);
      send({ type: 'error', message: error.message });
      res.end();
    } finally {
      clearInterval(keepaliveTimer);
      clearTimeout(streamTimeoutTimer);
    }
  });

  // ── Peer comparison table ─────────────────────────────────────────────────────
  // Subject stock + 4 direct sector competitors on PE / ROE / D-E / Rev-growth (from
  // Gemini grounded search — Yahoo's ratio endpoint needs an auth crumb and is
  // unreliable from server IPs) plus Price and 52W-return (live from Yahoo's v8 chart,
  // fetched for all symbols in parallel). 24-hour cache per subject ticker.
  app.post("/api/pipeline/peer-comparison", async (req, res) => {
    const { ticker } = req.body;
    if (!ticker) return res.status(400).json({ error: "Missing ticker" });
    const cleanTicker = ticker.toUpperCase().replace(".NS", "").replace(".BO", "").trim();

    const cacheKey = `PEERCMP_${cleanTicker}`;
    const cached = reportCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp) < PEER_CMP_CACHE_TTL_MS) {
      console.log(`[CACHE] PEERCMP HIT — ${cleanTicker}`);
      return res.json({ ...cached.data, cached: true });
    }
    console.log(`[CACHE] PEERCMP MISS — ${cleanTicker}`);

    const num = (v: any): number | null => {
      if (v === null || v === undefined) return null;
      const n = typeof v === "string" ? parseFloat(v.replace(/[^0-9.\-]/g, "")) : Number(v);
      return Number.isFinite(n) ? n : null;
    };
    // Gemini is inconsistent about percentages — it returns ROE / revenue-growth either as
    // a percent (37.1) or as a fraction (0.371). Normalise the two PERCENT metrics to a
    // percent number: anything with |value| < 1 is treated as a fraction and ×100. (Not
    // applied to P/E or Debt-to-Equity, which are legitimately sub-1 ratios.)
    const pctNorm = (v: any): number | null => {
      const n = num(v);
      if (n === null) return null;
      const out = Math.abs(n) < 1 ? n * 100 : n;
      return Math.round(out * 10) / 10;
    };
    const positiveNum = (v: any): number | null => {
      const n = num(v);
      return n !== null && n > 0 ? n : null;
    };
    // Live Yahoo metrics for one base symbol: price + 52W high/low + trailing 52W return.
    // Same unauthenticated v8 chart endpoint the price route uses; range=1y gives the
    // first close needed for the return calc. Tries NSE then BSE.
    const yahooLive = async (base: string) => {
      for (const suffix of [".NS", ".BO"]) {
        try {
          const r = await fetch(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(base + suffix)}?interval=1d&range=1y`,
            { headers: { "User-Agent": "Mozilla/5.0 (compatible; EquityAI/1.0)" } }
          );
          if (!r.ok) continue;
          const j: any = await r.json();
          const result = j?.chart?.result?.[0];
          const meta = result?.meta;
          const price = meta?.regularMarketPrice;
          if (typeof price !== "number" || price <= 0) continue;
          const closes: number[] = (result?.indicators?.quote?.[0]?.close || []).filter(
            (v: any) => typeof v === "number" && v > 0
          );
          const firstClose = closes.length ? closes[0] : null;
          const week52Return = firstClose ? Math.round(((price - firstClose) / firstClose) * 1000) / 10 : null;
          return {
            price: Math.round(price * 100) / 100,
            fiftyTwoWeekHigh: typeof meta.fiftyTwoWeekHigh === "number" ? meta.fiftyTwoWeekHigh : null,
            fiftyTwoWeekLow: typeof meta.fiftyTwoWeekLow === "number" ? meta.fiftyTwoWeekLow : null,
            week52Return,
          };
        } catch { /* try next suffix */ }
      }
      return null;
    };

    // Use Gemini to select genuinely comparable peers, then overlay the numeric
    // chart inputs from each company's published Screener page.
    const screenerFundamentals = async (base: string) => {
      for (const sourceUrl of [
        `https://www.screener.in/company/${encodeURIComponent(base)}/consolidated/`,
        `https://www.screener.in/company/${encodeURIComponent(base)}/`,
      ]) {
        try {
          const response = await fetch(sourceUrl, {
            headers: { "User-Agent": "AlphaSynth research dossier/1.0" },
            signal: AbortSignal.timeout(20_000),
          });
          if (!response.ok) continue;
          const html = await response.text();
          const strip = (value: string) => value.replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
          const metricMap = new Map<string, number>();
          const topRatios = html.match(/<ul[^>]*id=["']top-ratios["'][\s\S]*?<\/ul>/i)?.[0] || "";
          for (const item of topRatios.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
            const name = strip(item[1].match(/<span[^>]*class=["'][^"']*\bname\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || "");
            const rawValue = strip(item[1].match(/<span[^>]*class=["'][^"']*\bnumber\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || "");
            const value = Number(rawValue.replace(/[,\u20b9%\s]/g, ""));
            if (name && Number.isFinite(value)) metricMap.set(name.toLowerCase(), value);
          }

          const section = html.match(/<section[^>]*id=["']quarters["'][\s\S]*?<\/section>/i)?.[0] || "";
          const matrix = [...section.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
            .map((match) => [...match[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => strip(cell[1])))
            .filter((cells) => cells.length > 1);
          const periods = (matrix[0] || []).slice(1);
          const valuesFor = (pattern: RegExp) => {
            const row = matrix.find((cells) => pattern.test(cells[0] || ""));
            return (row?.slice(1) || []).map((value) => {
              if (!value || /^(?:-|N\/?A)$/i.test(value.trim())) return null;
              const parsed = Number(value.replace(/[,\u20b9%\s]/g, ""));
              return Number.isFinite(parsed) ? parsed : null;
            });
          };
          const sales = valuesFor(/^Sales\b/i);
          const margins = valuesFor(/^OPM\s*%/i);
          const epsRows = valuesFor(/^EPS in Rs\b/i);
          if (!periods.length || !sales.length || !margins.length) continue;
          const latest = periods.length - 1;
          const priorYear = latest - 4;
          const revenueGrowthYoY = priorYear >= 0 && sales[latest] != null && sales[priorYear] != null && sales[priorYear] !== 0
            ? (Number(sales[latest]) - Number(sales[priorYear])) / Math.abs(Number(sales[priorYear])) * 100 : null;
          const sumFour = (values: Array<number | null>) => values.length === 4 && values.every((value) => value != null)
            ? values.reduce<number>((total, value) => total + Number(value), 0) : null;
          const currentEps = sumFour(epsRows.slice(Math.max(0, latest - 3), latest + 1));
          const previousEps = sumFour(epsRows.slice(Math.max(0, latest - 7), Math.max(0, latest - 3)));
          const epsGrowthYoY = currentEps != null && previousEps != null && previousEps !== 0
            ? (currentEps - previousEps) / Math.abs(previousEps) * 100 : null;
          const price = metricMap.get("current price") ?? null;
          const pe = metricMap.get("stock p/e") ?? null;
          const bookValue = metricMap.get("book value") ?? null;
          return {
            epsTtm: currentEps,
            epsGrowthYoY,
            peg: pe != null && epsGrowthYoY != null && epsGrowthYoY > 0 ? pe / epsGrowthYoY : null,
            pe,
            pb: price != null && bookValue != null && bookValue > 0 ? price / bookValue : null,
            roe: metricMap.get("roe") ?? null,
            roce: metricMap.get("roce") ?? null,
            revenueGrowthYoY,
            operatingMargin: margins[latest] ?? null,
            marketCapCr: metricMap.get("market cap") ?? null,
            sourceUrl,
          };
        } catch { /* try standalone page */ }
      }
      return null;
    };

    const screenerIndustryPeers = async (base: string) => {
      try {
        let companyHtml = "";
        for (const sourceUrl of [
          `https://www.screener.in/company/${encodeURIComponent(base)}/consolidated/`,
          `https://www.screener.in/company/${encodeURIComponent(base)}/`,
        ]) {
          const response = await fetch(sourceUrl, {
            headers: { "User-Agent": "AlphaSynth research dossier/1.0" },
            signal: AbortSignal.timeout(20_000),
          });
          if (response.ok) { companyHtml = await response.text(); break; }
        }
        if (!companyHtml) return [];
        const industryAnchor = [...companyHtml.matchAll(/<a\b[^>]*>/gi)]
          .map((match) => match[0])
          .find((tag) => /title=["']Industry["']/i.test(tag) && /href=["']\/market\//i.test(tag));
        const industryPath = industryAnchor?.match(/href=["']([^"']+)["']/i)?.[1];
        if (!industryPath) return [];
        const response = await fetch(new URL(industryPath, "https://www.screener.in").toString(), {
          headers: { "User-Agent": "AlphaSynth research dossier/1.0" },
          signal: AbortSignal.timeout(20_000),
        });
        if (!response.ok) return [];
        const html = await response.text();
        const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => {
          const anchor = row[1].match(/<a[^>]+href=["']\/company\/([^/"']+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
          if (!anchor) return null;
          const ticker = anchor[1].toUpperCase().replace(/[^A-Z0-9&-]/g, "");
          const name = anchor[2].replace(/<[^>]+>/g, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
          return ticker && name ? { ticker, name } : null;
        }).filter((row): row is { ticker: string; name: string } => Boolean(row));
        const unique = [...new Map(rows.map((row) => [row.ticker, row])).values()];
        const target = unique.find((row) => row.ticker === base);
        return [target, ...unique.filter((row) => row.ticker !== base)].filter((row): row is { ticker: string; name: string } => Boolean(row)).slice(0, 5);
      } catch {
        return [];
      }
    };

    try {
      const ai = getGenAI();
      const todayStr = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

      // Ground Gemini with the EXACT company behind the ticker (from Yahoo). Obscure
      // smallcap symbols like "VISL" are otherwise misidentified, leading to wrong-sector
      // peers. Yahoo reliably maps the symbol to the real company name.
      const subjectInfo = await verifyNseBse(cleanTicker);
      const subjectName = subjectInfo?.name || cleanTicker;

      // Stage 1 — grounded search: subject's sector + 4 direct competitors and fundamentals.
      const groundPrompt = `
        You are an equity research analyst. The subject is the Indian NSE-listed stock "${cleanTicker}" — this is the company "${subjectName}". Treat THIS exact company as the subject (do not confuse it with similarly-named companies).
        STEP 1: Determine "${subjectName}"'s exact sector/industry (use Screener.in or Moneycontrol).
        STEP 2: Pick the 4 MOST DIRECT NSE-listed competitors in that same industry (similar business, comparable size where possible). They MUST be in the same sector as "${subjectName}". Do NOT default to RELIANCE/TCS/HDFCBANK unless they are genuine direct peers.
        STEP 3: For the subject AND each of the 4 peers, give as of ${todayStr}:
          - exact NSE ticker symbol (no exchange suffix)
          - short company name
          - EPS (trailing twelve months), plain INR number
          - EPS growth YoY %, plain number
          - PEG ratio, if directly published; otherwise omit it
          - P/E ratio (trailing twelve months), plain number
          - Price-to-Book ratio, plain number
          - ROE % (return on equity), plain number
          - ROCE % (return on capital employed), plain number
          - Debt-to-Equity ratio, plain number. This must be the dimensionless ratio itself, not debt, equity or market-capitalisation in INR. Omit it when the ratio is not explicitly published or economically comparable.
          - Revenue growth YoY %, plain number
          - Operating margin %, plain number
          - Market capitalisation in INR crores, plain number (e.g. 1769000)
        Use a consistent trailing or latest annual basis across the peer set and state the source basis. For banks and lenders, omit ROCE and Debt-to-Equity when they are not economically comparable. If a metric is genuinely unavailable for a company, write "N/A" (do NOT guess or output 0). Return a labelled list of all 5 companies with all metrics.`;
      const searchResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: groundPrompt }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 },
      });
      const rawText = searchResult.text || "";

      // Stage 2 — structure to JSON. Subject FIRST with isTarget=true; null for missing.
      const structResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text:
`Convert the peer data below into JSON for subject "${cleanTicker}" (${subjectName}).
Rules: extract ONLY values explicitly stated in the text. If a metric is missing or "N/A", OMIT that field entirely — never output 0 or a guess. isTarget=true ONLY for ${cleanTicker} and it must be the FIRST element; tickers are NSE symbols without suffix; epsTtm/epsGrowthYoY/peg/pe/pb/roe/roce/debtEquity/revenueGrowthYoY/operatingMargin/marketCap are plain numbers (no %, ₹, commas); marketCap is in INR crores. debtEquity must be the dimensionless published ratio, never a rupee balance or market-cap number; omit it if uncertain.

Source data:
${rawText}` }] }],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 8192,
          responseSchema: {
            type: "OBJECT",
            properties: {
              companies: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    ticker: { type: "STRING" },
                    name: { type: "STRING" },
                    epsTtm: { type: "NUMBER" },
                    epsGrowthYoY: { type: "NUMBER" },
                    peg: { type: "NUMBER" },
                    pe: { type: "NUMBER" },
                    pb: { type: "NUMBER" },
                    roe: { type: "NUMBER" },
                    roce: { type: "NUMBER" },
                    debtEquity: { type: "NUMBER" },
                    revenueGrowthYoY: { type: "NUMBER" },
                    operatingMargin: { type: "NUMBER" },
                    marketCap: { type: "NUMBER" },
                    isTarget: { type: "BOOLEAN" },
                  },
                  required: ["ticker", "name", "isTarget"],
                },
              },
            },
            required: ["companies"],
          },
        },
      });
      const parsed = JSON.parse(sanitizeGroundingJson(structResult.text || "{}"));

      const seen = new Set<string>();
      let companies = (Array.isArray(parsed.companies) ? parsed.companies : [])
        .map((c: any) => ({
          ticker: String(c.ticker || c.symbol || "").toUpperCase().replace(/[^A-Z0-9&-]/g, ""),
          name: c.name || String(c.ticker || "").toUpperCase(),
          epsTtm: num(c.epsTtm ?? c.eps),
          epsGrowthYoY: pctNorm(c.epsGrowthYoY ?? c.epsGrowth),
          peg: positiveNum(c.peg ?? c.pegRatio),
          pe: positiveNum(c.pe ?? c.peRatio),
          pb: positiveNum(c.pb ?? c.priceToBook),
          roe: pctNorm(c.roe ?? c.returnOnEquity),
          roce: pctNorm(c.roce ?? c.returnOnCapitalEmployed),
          debtEquity: sanitizeDebtEquity(c.debtEquity ?? c.debtToEquity),
          revenueGrowthYoY: pctNorm(c.revenueGrowthYoY ?? c.revenueGrowth),
          operatingMargin: pctNorm(c.operatingMargin ?? c.operatingMarginPct),
          marketCapCr: positiveNum(c.marketCap ?? c.marketCapCr ?? c.market_cap),
          isTarget: false,
        }))
        .filter((c: any) => c.ticker && !seen.has(c.ticker) && seen.add(c.ticker));

      // Screener's industry classification supplies a stable fallback peer set and
      // avoids symbol hallucinations such as UNITEDSPR instead of UNITDSPR.
      const industryPeers = await screenerIndustryPeers(cleanTicker);
      if (industryPeers.length >= 3) {
        const modelByTicker = new Map<string, any>(companies.map((company: any) => [company.ticker, company]));
        companies = industryPeers.map((peer) => ({
          ...(modelByTicker.get(peer.ticker) || {}),
          ticker: peer.ticker,
          name: peer.name,
          isTarget: peer.ticker === cleanTicker,
        }));
      }

      // Force the subject to be present and first, flagged as the target.
      let target = companies.find((c: any) => c.ticker === cleanTicker);
      if (!target) { target = { ticker: cleanTicker, name: subjectName, epsTtm: null, epsGrowthYoY: null, peg: null, pe: null, pb: null, roe: null, roce: null, debtEquity: null, revenueGrowthYoY: null, operatingMargin: null, marketCapCr: null, isTarget: true }; }
      target.isTarget = true;
      if (target.name === cleanTicker) target.name = subjectName;
      const ordered = [target, ...companies.filter((c: any) => c.ticker !== cleanTicker)].slice(0, 5);

      // Overlay live Yahoo PRICE + 52W return from the open v8/chart endpoint (per symbol,
      // in parallel). All fundamentals — P/E, market cap, ROE, D-E, revenue growth — come
      // from the SINGLE Gemini grounded call above. Yahoo's fundamental endpoints
      // (v7/quote, quoteSummary) require a crumb that Yahoo 429-blocks from datacenter IPs
      // like Cloud Run, so they are unreachable server-side; the open chart endpoint
      // (price, 52W) is the only Yahoo data we can rely on.
      const [live, published] = await Promise.all([
        Promise.all(ordered.map((c: any) => yahooLive(c.ticker))),
        Promise.all(ordered.map((c: any) => screenerFundamentals(c.ticker))),
      ]);
      const rows = ordered.map((c: any, i: number) => ({
        ...c,
        // Final response-boundary check protects every upstream and fallback path.
        // An invalid value is withheld rather than guessed or silently corrected.
        debtEquity: sanitizeDebtEquity(c.debtEquity),
        epsTtm: published[i]?.epsTtm ?? c.epsTtm,
        epsGrowthYoY: published[i]?.epsGrowthYoY ?? c.epsGrowthYoY,
        peg: published[i]?.peg ?? c.peg,
        pe: published[i]?.pe ?? c.pe,
        pb: published[i]?.pb ?? c.pb,
        roe: published[i]?.roe ?? c.roe,
        roce: published[i]?.roce ?? c.roce,
        revenueGrowthYoY: published[i]?.revenueGrowthYoY ?? c.revenueGrowthYoY,
        operatingMargin: published[i]?.operatingMargin ?? c.operatingMargin,
        marketCapCr: published[i]?.marketCapCr ?? c.marketCapCr,
        fundamentalsSourceUrl: published[i]?.sourceUrl ?? null,
        price: live[i]?.price ?? null,                 // Yahoo
        week52Return: live[i]?.week52Return ?? null,   // Yahoo
        fiftyTwoWeekHigh: live[i]?.fiftyTwoWeekHigh ?? null,
        fiftyTwoWeekLow: live[i]?.fiftyTwoWeekLow ?? null,
      }));

      const payload = { ticker: cleanTicker, rows };
      reportCache.set(cacheKey, { data: payload, timestamp: Date.now() });
      console.log(`[CACHE] PEERCMP WRITTEN — ${cleanTicker} (${rows.length} rows)`);
      res.json(payload);
    } catch (error: any) {
      console.error(`[peer-comparison/${cleanTicker}] Error:`, error?.message || error);
      res.json({ ticker: cleanTicker, rows: [], isFallback: true });
    }
  });

  // ── Quarterly financial history ───────────────────────────────────────────────
  // Dossier claim extraction is deliberately strict and may admit only the latest
  // quarter. Charts need a comparable series, so retrieve a separately labelled,
  // source-traced history rather than inventing prior periods or leaving blank art.
  const decodeTableText = (html: string): string => html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#8377;|&₹;/gi, "Rs.")
    .replace(/\s+/g, " ")
    .trim();

  const parseScreenerQuarterlyHistory = async (ticker: string, cutoff: string) => {
    const candidates = [
      `https://www.screener.in/company/${encodeURIComponent(ticker)}/consolidated/`,
      `https://www.screener.in/company/${encodeURIComponent(ticker)}/`,
    ];
    for (const sourceUrl of candidates) {
      const response = await fetch(sourceUrl, {
        headers: { "User-Agent": "AlphaSynth research dossier/1.0" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) continue;
      const html = await response.text();
      const section = html.match(/<section[^>]*id=["']quarters["'][\s\S]*?<\/section>/i)?.[0];
      if (!section) continue;
      const matrix = [...section.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
        .map((match) => [...match[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)]
          .map((cell) => decodeTableText(cell[1])))
        .filter((cells) => cells.length > 1);
      const header = matrix[0] || [];
      const periods = header.slice(1);
      if (!periods.length) continue;

      const valuesFor = (pattern: RegExp) => {
        const row = matrix.find((cells) => pattern.test(cells[0] || ""));
        return row?.slice(1) || [];
      };
      const sales = valuesFor(/^Sales\b/i);
      const operatingProfit = valuesFor(/^Operating Profit\b/i);
      const operatingMargin = valuesFor(/^OPM\s*%/i);
      const netProfit = valuesFor(/^Net Profit\b/i);
      const eps = valuesFor(/^EPS in Rs\b/i);
      if (!sales.length || !operatingProfit.length) continue;

      const numberOrNull = (value: string | undefined): number | null => {
        if (!value || /^(?:-|N\/?A)$/i.test(value.trim())) return null;
        const parsed = Number(value.replace(/[,\u20b9%\s]/g, "").replace(/^Rs\.?/i, ""));
        return Number.isFinite(parsed) ? parsed : null;
      };
      const periodDate = (period: string): string | null => {
        const match = period.match(/^(Mar|Jun|Sep|Dec)\s+(\d{4})$/i);
        if (!match) return null;
        const monthEnd: Record<string, string> = { mar: "03-31", jun: "06-30", sep: "09-30", dec: "12-31" };
        return `${match[2]}-${monthEnd[match[1].toLowerCase()]}`;
      };
      const basis = /\/consolidated\/$/i.test(sourceUrl) ? "consolidated" : "standalone";
      const rows = periods.map((period, index) => ({
        period,
        basis,
        revenueCr: numberOrNull(sales[index]),
        ebitdaCr: numberOrNull(operatingProfit[index]),
        ebitdaMarginPct: numberOrNull(operatingMargin[index]),
        patCr: numberOrNull(netProfit[index]),
        eps: numberOrNull(eps[index]),
        profitMetric: "operating_profit" as const,
        sourceUrl,
        sourceLabel: "Screener quarterly results (supplemental; verify against exchange filing)",
      })).filter((row) => {
        const date = periodDate(row.period);
        return date && date <= cutoff && [row.revenueCr, row.ebitdaCr, row.ebitdaMarginPct, row.patCr, row.eps]
          .filter((value) => value !== null).length >= 3;
      }).slice(-8).reverse();
      if (rows.length >= 2) return { rows, sourceUrl, basis };
    }
    return null;
  };

  app.post("/api/pipeline/quarterly-performance", async (req, res) => {
    const ticker = String(req.body?.ticker || "").toUpperCase().replace(".NS", "").replace(".BO", "").trim();
    if (!ticker) return res.status(400).json({ error: "Missing ticker" });

    const requestedCutoff = String(req.body?.information_cutoff || req.body?.cutoff || "");
    const cutoff = /^\d{4}-\d{2}-\d{2}$/.test(requestedCutoff) ? requestedCutoff : new Date().toISOString().slice(0, 10);
    const cacheKey = `QUARTERLY_${ticker}_${cutoff}`;
    const cached = reportCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp) < EXTRAS_CACHE_TTL_MS) {
      return res.status(cached.data?.complete ? 200 : 422).json({ ...cached.data, cached: true });
    }

    const finiteOrNull = (value: unknown): number | null => {
      if (value === null || value === undefined || value === "") return null;
      const parsed = typeof value === "string" ? Number(value.replace(/[,₹%]/g, "").trim()) : Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    };

    try {
      const subjectInfo = await verifyNseBse(ticker);
      const companyName = subjectInfo?.name || ticker;
      const deterministic = await parseScreenerQuarterlyHistory(ticker, cutoff);
      if (deterministic) {
        const payload = { ticker, companyName, rows: deterministic.rows, complete: true, method: "published_table" };
        reportCache.set(cacheKey, { data: payload, timestamp: Date.now() });
        return res.json(payload);
      }

      // Fallback for sites that Screener does not cover. This path is deliberately
      // secondary because grounded prose extraction is less reliable for tables.
      const ai = getGenAI();
      const research = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: `Research the latest four to eight REPORTED quarters for ${companyName} (${ticker}), using information published on or before ${cutoff}. Prefer consolidated results and use a consistent basis. For each quarter return period, revenue from operations in INR crore, EBITDA in INR crore, EBITDA margin percent, PAT in INR crore and diluted or basic EPS in INR. Use the company's official results, NSE/BSE filings or investor presentations as primary evidence; Screener.in or Moneycontrol may only fill a missing historical row. Never estimate, annualise or convert a year-to-date number into a quarter. Give a direct source URL for every row and clearly identify the source. If two sources disagree, retain the official filing value and note the official source.` }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 },
      });

      const structured = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: `Convert the following sourced research into JSON. Keep only explicitly reported quarterly figures. Omit unavailable fields; never use zero as a missing value. Use INR crore and percentages as plain numbers. Preserve the direct source URL for every row.\n\n${research.text || ""}` }] }],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 8192,
          responseSchema: {
            type: "OBJECT",
            properties: {
              rows: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    period: { type: "STRING" },
                    basis: { type: "STRING", enum: ["consolidated", "standalone", "unknown"] },
                    revenueCr: { type: "NUMBER" },
                    ebitdaCr: { type: "NUMBER" },
                    ebitdaMarginPct: { type: "NUMBER" },
                    patCr: { type: "NUMBER" },
                    eps: { type: "NUMBER" },
                    sourceUrl: { type: "STRING" },
                    sourceLabel: { type: "STRING" },
                  },
                  required: ["period", "basis", "sourceUrl", "sourceLabel"],
                },
              },
            },
            required: ["rows"],
          },
        },
      });

      const parsed = JSON.parse(sanitizeGroundingJson(structured.text || "{}"));
      const seen = new Set<string>();
      const rows = (Array.isArray(parsed.rows) ? parsed.rows : []).map((row: any) => ({
        period: String(row.period || "").trim(),
        basis: ["consolidated", "standalone"].includes(row.basis) ? row.basis : "unknown",
        revenueCr: finiteOrNull(row.revenueCr),
        ebitdaCr: finiteOrNull(row.ebitdaCr),
        ebitdaMarginPct: finiteOrNull(row.ebitdaMarginPct),
        patCr: finiteOrNull(row.patCr),
        eps: finiteOrNull(row.eps),
        profitMetric: "ebitda" as const,
        sourceUrl: /^https?:\/\//i.test(String(row.sourceUrl || "")) ? String(row.sourceUrl) : null,
        sourceLabel: String(row.sourceLabel || "Quarterly financial result").slice(0, 120),
      })).filter((row: any) => row.period && row.sourceUrl
        && [row.revenueCr, row.ebitdaCr, row.ebitdaMarginPct, row.patCr, row.eps].filter((value) => value !== null).length >= 2
        && !seen.has(row.period.toUpperCase()) && seen.add(row.period.toUpperCase())).slice(0, 8);

      const payload = { ticker, companyName, rows, complete: rows.length >= 2 };
      if (rows.length >= 2) reportCache.set(cacheKey, { data: payload, timestamp: Date.now() });
      return res.status(rows.length >= 2 ? 200 : 422).json(payload);
    } catch (error: any) {
      console.error(`[quarterly-performance/${ticker}]`, error?.message || error);
      return res.status(502).json({ error: "Quarterly financial history could not be verified.", ticker, rows: [] });
    }
  });

  // ── Report extras ─────────────────────────────────────────────────────────────
  // One grounded Gemini call that returns the data behind three UI features:
  //  • Executive Summary card (company one-liner + key defining number)
  //  • Signal justification popup (2-3 supporting data points + plain explanation)
  //  • Shareholding Pattern section (promoter/FII/DII/MF/retail % + QoQ trend)
  // 24-hour cache per subject ticker. The signal VERDICT itself comes from the report
  // (passed in) so the popup stays consistent with the badge; here we only justify it.
  app.post("/api/pipeline/report-extras", async (req, res) => {
    const { ticker, signal, context } = req.body;
    if (!ticker) return res.status(400).json({ error: "Missing ticker" });
    const cleanTicker = ticker.toUpperCase().replace(".NS", "").replace(".BO", "").trim();

    const cacheKey = `EXTRAS_${cleanTicker}`;
    const cached = reportCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp) < EXTRAS_CACHE_TTL_MS) {
      console.log(`[CACHE] EXTRAS HIT — ${cleanTicker}`);
      return res.json({ ...cached.data, cached: true });
    }
    console.log(`[CACHE] EXTRAS MISS — ${cleanTicker}`);

    const num = (v: any): number | null => {
      if (v === null || v === undefined) return null;
      const n = typeof v === "string" ? parseFloat(v.replace(/[^0-9.\-]/g, "")) : Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const trend = (t: any): 'up' | 'down' | 'stable' | null => {
      const s = String(t || '').toLowerCase();
      if (/(up|increas|rising|higher|▲)/.test(s)) return 'up';
      if (/(down|decreas|falling|lower|▼)/.test(s)) return 'down';
      if (/(stable|unchang|flat|same|→)/.test(s)) return 'stable';
      return null;
    };

    try {
      const ai = getGenAI();
      const subjectInfo = await verifyNseBse(cleanTicker);
      const subjectName = subjectInfo?.name || cleanTicker;
      const todayStr = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
      const sig = String(signal || 'NEUTRAL').toUpperCase();

      const groundPrompt = `
        You are an equity analyst. Subject: the NSE-listed company "${cleanTicker}" (${subjectName}).
        Using grounded search (Screener.in, Moneycontrol, NSE filings, trendlyne), provide, as of ${todayStr}:
        Prefer the official company website and the latest NSE/BSE filings for company identity, history, promoters and ownership. Use secondary financial sites only when an official source is unavailable.
        1. companyLine: one sentence (max 20 words) on what the company does.
        2. companyHistory: a neutral two-sentence history (max 75 words) covering origin/founding and major evolution; do not use promotional language.
        3. promoterNames: the names of the current disclosed promoters or promoter group principals. Do not infer names from management titles.
        4. keyNumber: the single most defining current number for this stock right now, as a short phrase (e.g. "P/E 28x", "ARPU ₹245 (+15% YoY)", "Net debt ₹1.2L cr").
        5. biggestRisk: the single biggest risk in one short line.
        6. signalSupport: 2-3 specific data points that justify a "${sig}" signal for this stock, plus a one-line plain-English explanation of what "${sig}" means for a retail investor here.
        7. shareholdingAsOf: the latest disclosed quarter/date for the ownership figures.
        8. shareholding: the LATEST quarter shareholding pattern with the change vs the PREVIOUS quarter for each of: promoter, FII, DII, mutual funds, retail/public. Give the percentage (number) and whether it went up / down / stable QoQ. Use one dated filing basis. Never use 0 as a placeholder for a missing figure; omit an unavailable category.
        9. sourceUrls: up to five direct URLs actually used for company history, promoter identity or shareholding.
        10. publicCommentary: a balanced summary of current, dated PUBLIC MARKET OPINION from up to five traceable sources. Include up to two professional publication/analyst views and up to two clearly separated investor-forum or social-media views (for example ValuePickr, Reddit or Stocktwits) when traceable. For every viewpoint return sourceName, sourceType (publication/analyst/investor_forum/social_media), publishedAt, stance (positive/cautious/mixed/negative), a neutral paraphrase of at most 45 words, and the direct URL. Do not treat opinions as company facts. Do not repeat allegations or present user-generated claims as verified. Exclude posts without a stable, dated page.
        Report actual figures; if a value is genuinely unavailable say N/A. Return a clear labelled list.`;
      const searchResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: groundPrompt }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 },
      });
      const rawText = searchResult.text || "";

      const structResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text:
`Convert the research below into JSON for ${cleanTicker} (${subjectName}). Extract ONLY stated values; use null for anything missing. Percentages are plain numbers (no % sign). trend is one of "up","down","stable".

Research:
${rawText}` }] }],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 4096,
          responseSchema: {
            type: "OBJECT",
            properties: {
              companyLine: { type: "STRING" },
              companyHistory: { type: "STRING" },
              promoterNames: { type: "ARRAY", items: { type: "STRING" } },
              keyNumber: { type: "STRING" },
              biggestRisk: { type: "STRING" },
              signalDataPoints: { type: "ARRAY", items: { type: "STRING" } },
              signalPlainExplanation: { type: "STRING" },
              shareholding: {
                type: "OBJECT",
                properties: {
                  promoter: { type: "OBJECT", properties: { value: { type: "NUMBER" }, trend: { type: "STRING" } } },
                  fii: { type: "OBJECT", properties: { value: { type: "NUMBER" }, trend: { type: "STRING" } } },
                  dii: { type: "OBJECT", properties: { value: { type: "NUMBER" }, trend: { type: "STRING" } } },
                  mutualFund: { type: "OBJECT", properties: { value: { type: "NUMBER" }, trend: { type: "STRING" } } },
                  retail: { type: "OBJECT", properties: { value: { type: "NUMBER" }, trend: { type: "STRING" } } },
                },
              },
              shareholdingAsOf: { type: "STRING" },
              sourceUrls: { type: "ARRAY", items: { type: "STRING" } },
              publicCommentary: {
                type: "OBJECT",
                properties: {
                  asOf: { type: "STRING" },
                  summary: { type: "STRING" },
                  viewpoints: {
                    type: "ARRAY",
                    items: {
                      type: "OBJECT",
                      properties: {
                        sourceName: { type: "STRING" },
                        sourceType: { type: "STRING" },
                        publishedAt: { type: "STRING" },
                        stance: { type: "STRING" },
                        summary: { type: "STRING" },
                        url: { type: "STRING" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      const parsed = JSON.parse(sanitizeGroundingJson(structResult.text || "{}"));
      const sh = parsed.shareholding || {};
      const shCat = (c: any) => {
        const value = num(c?.value);
        return c && (c.value !== undefined || c.trend !== undefined)
          ? { value: value !== null && value >= 0 && value <= 100 ? value : null, trend: trend(c.trend) }
          : { value: null, trend: null };
      };
      const sanitizedShareholding = {
        promoter: shCat(sh.promoter),
        fii: shCat(sh.fii),
        dii: shCat(sh.dii),
        mutualFund: shCat(sh.mutualFund || sh.mf),
        retail: shCat(sh.retail || sh.public),
      };
      // A wholly unavailable table sometimes arrives as five zeroes. That cannot
      // describe a share register, so withhold the block instead of showing false precision.
      const hasUsableShareholding = Object.values(sanitizedShareholding)
        .some((category) => category.value !== null && category.value > 0);

      const payload = {
        ticker: cleanTicker,
        companyName: subjectName,
        executiveSummary: {
          companyLine: parsed.companyLine || null,
          companyHistory: parsed.companyHistory || null,
          keyNumber: parsed.keyNumber || null,
          biggestRisk: parsed.biggestRisk || null,
        },
        promoterNames: Array.isArray(parsed.promoterNames)
          ? parsed.promoterNames.filter((name: any) => typeof name === "string" && name.trim()).slice(0, 8)
          : [],
        signal: {
          verdict: sig,
          dataPoints: Array.isArray(parsed.signalDataPoints) ? parsed.signalDataPoints.filter((x: any) => typeof x === 'string' && x.trim()).slice(0, 3) : [],
          plainExplanation: parsed.signalPlainExplanation || null,
        },
        shareholding: hasUsableShareholding ? sanitizedShareholding : {},
        shareholdingAsOf: hasUsableShareholding ? (parsed.shareholdingAsOf || null) : null,
        sourceUrls: Array.isArray(parsed.sourceUrls)
          ? parsed.sourceUrls.filter((url: any) => typeof url === "string" && /^https:\/\//i.test(url)).slice(0, 5)
          : [],
        publicCommentary: parsed.publicCommentary && typeof parsed.publicCommentary === "object"
          ? {
              asOf: typeof parsed.publicCommentary.asOf === "string" ? parsed.publicCommentary.asOf : null,
              summary: typeof parsed.publicCommentary.summary === "string" ? parsed.publicCommentary.summary.slice(0, 450) : null,
              viewpoints: Array.isArray(parsed.publicCommentary.viewpoints)
                ? parsed.publicCommentary.viewpoints.filter((item: any) => item && typeof item.url === "string" && /^https:\/\//i.test(item.url) && typeof item.summary === "string").slice(0, 5).map((item: any) => ({
                    sourceName: String(item.sourceName || "Public commentary").slice(0, 80),
                    sourceType: ["publication", "analyst", "investor_forum", "social_media"].includes(String(item.sourceType).toLowerCase()) ? String(item.sourceType).toLowerCase() : "publication",
                    publishedAt: typeof item.publishedAt === "string" ? item.publishedAt.slice(0, 40) : null,
                    stance: ["positive", "cautious", "mixed", "negative"].includes(String(item.stance).toLowerCase()) ? String(item.stance).toLowerCase() : "mixed",
                    summary: item.summary.slice(0, 320),
                    url: item.url,
                  }))
                : [],
            }
          : null,
      };
      reportCache.set(cacheKey, { data: payload, timestamp: Date.now() });
      console.log(`[CACHE] EXTRAS WRITTEN — ${cleanTicker}`);
      res.json(payload);
    } catch (error: any) {
      console.error(`[report-extras/${cleanTicker}] Error:`, error?.message || error);
      res.json({ ticker: cleanTicker, executiveSummary: {}, signal: { dataPoints: [] }, shareholding: {}, isFallback: true });
    }
  });

  // ── Daily midcap watchlist (landing page) ─────────────────────────────────────
  // Two lists — top-5 midcap non-banking and top-5 midcap NBFC — chosen by Gemini
  // grounded search (P/E, ROE, sector) with the 52-week position computed live from
  // Yahoo's chart endpoint. Cached per IST market day; the key rolls at 09:15 IST so
  // the first request after the open refreshes it. On failure we serve the last good
  // payload flagged stale.
  const NSE_SYMBOLS = new Set(NSE_EQUITIES.map((e) => e.symbol));
  const NSE_NAME = new Map(NSE_EQUITIES.map((e) => [e.symbol, e.name]));
  // Normalised-name → symbol, so we can recover a valid NSE symbol when Gemini returns a
  // slightly-off ticker (e.g. "CREDITACCESS" vs NSE "CREDITACC") but the name matches.
  const wlNormName = (s: string) => String(s || "").toLowerCase().replace(/\b(ltd|limited|corporation|corp|the)\b/g, "").replace(/[^a-z0-9]/g, "");
  const NSE_BY_NAME = new Map<string, string>();
  for (const e of NSE_EQUITIES) { const n = wlNormName(e.name); if (n && !NSE_BY_NAME.has(n)) NSE_BY_NAME.set(n, e.symbol); }
  // Resolve a Gemini candidate to a REAL NSE symbol: exact ticker → exact name → name prefix.
  const resolveNseSymbol = (c: any): string => {
    const t = String(c.ticker || c.symbol || "").toUpperCase().replace(/[^A-Z0-9&-]/g, "");
    if (NSE_SYMBOLS.has(t)) return t;
    const nm = wlNormName(c.name);
    if (nm.length >= 4) {
      const exact = NSE_BY_NAME.get(nm);
      if (exact) return exact;
      for (const [en, sym] of NSE_BY_NAME) { if (en.length >= 4 && (en.startsWith(nm) || nm.startsWith(en))) return sym; }
    }
    return t; // unresolved — will be dropped by the NSE_SYMBOLS filter downstream
  };

  const marketDayKey = (): string => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(new Date()).map((p) => [p.type, p.value]));
    let y = +parts.year, mo = +parts.month, d = +parts.day;
    const h = +parts.hour;
    if (h < 9) { // before 09:00 IST → previous market day (so the 09:00 warm-up builds today)
      const prev = new Date(Date.UTC(y, mo - 1, d) - 86400000);
      y = prev.getUTCFullYear(); mo = prev.getUTCMonth() + 1; d = prev.getUTCDate();
    }
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  // 52-week position (%) from Yahoo chart meta — reliable, unauthenticated.
  const week52Position = async (base: string): Promise<number | null> => {
    const meta = (await yahooChartMeta(base + ".NS")) || (await yahooChartMeta(base + ".BO"));
    if (!meta) return null;
    const p = meta.regularMarketPrice, hi = meta.fiftyTwoWeekHigh, lo = meta.fiftyTwoWeekLow;
    if (typeof p === "number" && typeof hi === "number" && typeof lo === "number" && hi > lo) {
      return Math.max(0, Math.min(100, Math.round(((p - lo) / (hi - lo)) * 100)));
    }
    return null;
  };

  // Build the watchlist (blocking, ~40-200s). Guarded by a lock so concurrent callers
  // (e.g. the scheduler warm-up and a page's ?fresh=1) share ONE build instead of stampeding.
  let watchlistBuildLock: Promise<any> | null = null;
  const buildWatchlist = (dayKey: string): Promise<any> => {
    if (watchlistBuildLock) return watchlistBuildLock;
    watchlistBuildLock = (async () => {
      const cacheKey = `WATCHLIST_${dayKey}`;
      const num = (v: any): number | null => {
        if (v === null || v === undefined) return null;
        const n = typeof v === "string" ? parseFloat(v.replace(/[^0-9.\-]/g, "")) : Number(v);
        return Number.isFinite(n) ? n : null;
      };
      const pctNorm = (v: any): number | null => {
        const n = num(v); if (n === null) return null;
        return Math.round((Math.abs(n) < 1 ? n * 100 : n) * 10) / 10;
      };
      const ai = getGenAI();
      const todayStr = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
      const groundPromptText = `
        You are an Indian equity screener. Using grounded search (Screener.in, Moneycontrol, NSE), as of ${todayStr} produce TWO lists of NSE-listed MIDCAP stocks (market capitalisation between ₹5,000 crore and ₹20,000 crore). Give AT LEAST 12 distinct real companies in EACH list so there is a wide pool to rank.
        LIST A — companies EXCLUDING banks, NBFCs and insurance, with a strong but SUSTAINABLE Return on Equity (roughly 15%–55%) and a reasonable trailing P/E. IMPORTANT: exclude companies whose ROE is inflated above ~60% by a tiny equity base, one-off gains or buybacks — we want durable operating ROE, not statistical outliers. For each: company name, exact NSE ticker, sector, trailing P/E, ROE %.
        LIST B — at least 12 distinct midcap NBFC (non-banking financial company) stocks in the same market-cap band, spanning sub-sectors: housing finance (e.g. Can Fin Homes, Home First, Aptus, Aavas, India Shelter), gold-loan and diversified lenders, vehicle finance, and microfinance (e.g. CreditAccess, Spandana, Fusion, Five-Star, MAS Financial, Poonawalla Fincorp, IIFL Finance). For each: company name, exact NSE ticker, trailing P/E, ROA % (return on assets), NIM % (net interest margin), Gross NPA %. Favour ROA above 1% and Gross NPA below 4%.
        Express P/E as a plain number and ROE / ROA / NIM / Gross NPA as PERCENTAGE numbers (e.g. write 2.5 for 2.5%, not 0.025). Use the EXACT NSE trading symbol as listed on nseindia.com (e.g. FIVESTAR not FIVESTARR). Use real current figures. If a value is genuinely unavailable, write N/A — never guess or use 0/-1 as a placeholder.`;

      // One grounded pass → structured JSON. Gemini is non-deterministic and sometimes
      // returns few usable names, so we run this TWICE in parallel and merge the pools.
      const buildRaw = async () => {
        try {
          const searchResult = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{ role: "user", parts: [{ text: groundPromptText }] }],
            config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 },
          });
          const rawText = searchResult.text || "";
          const structResult = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{ role: "user", parts: [{ text:
`Convert the screener research below into JSON. Extract ONLY stated values; null for anything missing/N/A. tickers are NSE symbols without suffix; pe/roe/roa/nim/grossNpa are plain PERCENTAGE-style numbers (no %, ₹).

Research:
${rawText}` }] }],
            config: {
              responseMimeType: "application/json",
              maxOutputTokens: 4096,
              responseSchema: {
                type: "OBJECT",
                properties: {
                  nonBanking: { type: "ARRAY", items: { type: "OBJECT", properties: {
                    name: { type: "STRING" }, ticker: { type: "STRING" }, sector: { type: "STRING" }, pe: { type: "NUMBER" }, roe: { type: "NUMBER" },
                  }, required: ["name", "ticker"] } },
                  nbfc: { type: "ARRAY", items: { type: "OBJECT", properties: {
                    name: { type: "STRING" }, ticker: { type: "STRING" }, pe: { type: "NUMBER" }, roa: { type: "NUMBER" }, nim: { type: "NUMBER" }, grossNpa: { type: "NUMBER" },
                  }, required: ["name", "ticker"] } },
                },
                required: ["nonBanking", "nbfc"],
              },
            },
          });
          const parsed = JSON.parse(sanitizeGroundingJson(structResult.text || "{}"));
          return { nb: Array.isArray(parsed.nonBanking) ? parsed.nonBanking : [], nf: Array.isArray(parsed.nbfc) ? parsed.nbfc : [] };
        } catch { return { nb: [], nf: [] }; }
      };
      const positive = (v: number | null) => (v !== null && v > 0 ? v : null); // ≤0 P/E/ROE/ROA → N/A

      // Table 1 — non-banking: real NSE symbols, plausible band (keeps the ROE ranking from
      // surfacing anomalies like 196% ROE), ranked ROE desc then PE asc, top 5. (No 52W yet.)
      const selectNB = (pool: any[]) => {
        const seen = new Set<string>();
        return pool
          .map((c: any) => { const ticker = resolveNseSymbol(c); return { name: NSE_NAME.get(ticker) || c.name || ticker, ticker, sector: c.sector || "—", pe: positive(num(c.pe)), roe: positive(pctNorm(c.roe)) }; })
          .filter((c: any) => c.ticker && NSE_SYMBOLS.has(c.ticker) && !seen.has(c.ticker) && seen.add(c.ticker))
          .filter((c: any) => c.roe != null && c.roe >= 10 && c.roe <= 60 && c.pe != null && c.pe >= 5 && c.pe <= 80)
          .sort((a: any, b: any) => (b.roe ?? -Infinity) - (a.roe ?? -Infinity) || (a.pe ?? Infinity) - (b.pe ?? Infinity))
          .slice(0, 5);
      };
      // Table 2 — NBFC: real NSE symbols; keep only ROA>1% AND GrossNPA in [0,4); rank PE asc
      // then ROA desc; top 5. ROA/NIM/GrossNPA taken as-is (percent) — not fraction-normalised.
      const selectNF = (pool: any[]) => {
        const seen = new Set<string>();
        return pool
          .map((c: any) => { const ticker = resolveNseSymbol(c); return { name: NSE_NAME.get(ticker) || c.name || ticker, ticker, pe: positive(num(c.pe)), roa: num(c.roa), nim: positive(num(c.nim)), grossNpa: num(c.grossNpa) }; })
          .filter((c: any) => c.ticker && NSE_SYMBOLS.has(c.ticker) && !seen.has(c.ticker) && seen.add(c.ticker))
          .filter((c: any) => c.roa != null && c.roa > 1 && c.grossNpa != null && c.grossNpa >= 0 && c.grossNpa < 4 && c.pe != null && c.pe >= 5 && c.pe <= 80)
          .sort((a: any, b: any) => (a.pe ?? Infinity) - (b.pe ?? Infinity) || (b.roa ?? -Infinity) - (a.roa ?? -Infinity))
          .slice(0, 5);
      };

      // One grounded attempt is usually enough; only retry (and merge the pool) if a table
      // came up short. Sequential — parallel grounded calls contend and blow up latency.
      const poolNB: any[] = []; const poolNF: any[] = [];
      let nbSel: any[] = []; let nfSel: any[] = [];
      for (let attempt = 0; attempt < 2; attempt++) {
        const raw = await buildRaw();
        poolNB.push(...raw.nb); poolNF.push(...raw.nf);
        nbSel = selectNB(poolNB); nfSel = selectNF(poolNF);
        if (nbSel.length >= 5 && nfSel.length >= 5) break;
      }
      const pos52 = await Promise.all(nbSel.map((c: any) => week52Position(c.ticker)));
      const nonBanking = nbSel.map((c: any, i: number) => ({ ...c, week52Position: pos52[i] }));
      const nbfc = nfSel;

      const payload = { asOf: dayKey, nonBanking, nbfc };
      const good = nonBanking.length >= 5 && nbfc.length >= 5;
      if (good) {
        reportCache.set(cacheKey, { data: payload, timestamp: Date.now() });
        reportCache.set("WATCHLIST_LAST", { data: payload, timestamp: Date.now() });
        console.log(`[watchlist] built for ${dayKey} — ${nonBanking.length} non-banking, ${nbfc.length} NBFC`);
        return { ...payload, stale: false };
      }
      // Short build — prefer the last good full result so the page never shows empty tables.
      const lastGood = reportCache.get("WATCHLIST_LAST");
      if (lastGood) {
        reportCache.set(cacheKey, lastGood); // pin for the day to avoid rebuilding every request
        console.log(`[watchlist] short build (${nonBanking.length}/${nbfc.length}) — serving last good`);
        return { ...lastGood.data, stale: true };
      }
      reportCache.set(cacheKey, { data: payload, timestamp: Date.now() });
      console.log(`[watchlist] best-effort build — ${nonBanking.length} non-banking, ${nbfc.length} NBFC`);
      return { ...payload, stale: false, partial: true };
    })().finally(() => { watchlistBuildLock = null; });
    return watchlistBuildLock;
  };

  // Instant-first watchlist: always return SOMETHING immediately (today's cache → last-good →
  // committed seed) so the page never blanks or spins. ?fresh=1 forces a fresh build and is
  // used by the 09:00 scheduler warm-up and by the frontend's background refresh.
  app.get("/api/watchlist", async (req, res) => {
    const dayKey = marketDayKey();
    const cacheKey = `WATCHLIST_${dayKey}`;
    try {
      if (req.query.fresh === "1") {
        const built = await buildWatchlist(dayKey);
        return res.json({ ...built, refreshing: false });
      }
      const today = reportCache.get(cacheKey);
      if (today && (Date.now() - today.timestamp) < 26 * 60 * 60 * 1000) {
        return res.json({ ...today.data, stale: false, refreshing: false });
      }
      const last = reportCache.get("WATCHLIST_LAST");
      if (last) return res.json({ ...last.data, stale: true, refreshing: true }); // instant; client will ?fresh=1
      if ((WATCHLIST_SEED.nonBanking || []).length) {
        return res.json({ asOf: dayKey, nonBanking: WATCHLIST_SEED.nonBanking, nbfc: WATCHLIST_SEED.nbfc, stale: true, refreshing: true });
      }
      const built = await buildWatchlist(dayKey); // nothing to show yet — must build
      return res.json({ ...built, refreshing: false });
    } catch (error: any) {
      console.error(`[watchlist] Error:`, error?.message || error);
      const last = reportCache.get("WATCHLIST_LAST");
      if (last) return res.json({ ...last.data, stale: true, refreshing: false });
      res.json({ asOf: dayKey, nonBanking: WATCHLIST_SEED.nonBanking || [], nbfc: WATCHLIST_SEED.nbfc || [], stale: true, refreshing: false });
    }
  });


  // ── Shared Company Research Dossier ────────────────────────────────────────
  // The dossier is shared by AlphaSynth and BMS. Social conversation is
  // explicitly non-scoring and the existing report pipeline remains available
  // while the pilot is validated.
  app.get("/api/dossier/companies", async (_req, res) => {
    const bmsBaseUrl = process.env.BMS_API_URL || "http://127.0.0.1:8000";
    try {
      const response = await fetch(`${bmsBaseUrl}/bms/lifecycle/current`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`BMS service returned HTTP ${response.status}`);
      const payload: any = await response.json();
      const monitoredUniverse = Array.isArray(payload.monitored_companies)
        ? payload.monitored_companies
        : payload.companies;
      const companies = Array.isArray(monitoredUniverse)
        ? monitoredUniverse.map((company: any) => ({
            symbol: String(company.symbol || "").toUpperCase(),
            name: String(company.company_name || company.symbol || ""),
            sector: company.sector_profile || company.sector || null,
            publication_eligibility: company.publication_eligibility || null,
          })).filter((company: any) => company.symbol)
        : [];
      return res.json({ company_count: companies.length, companies, source: "bms-monitored-universe" });
    } catch (error: any) {
      console.error("[dossier] company universe unavailable:", error?.message || error);
      return res.status(503).json({ company_count: 0, companies: [], unavailable: true });
    }
  });

  app.post("/api/dossier/generate", async (req, res) => {
    const ticker = String(req.body?.ticker || "").trim().toUpperCase();
    if (!ticker || !/^[A-Z0-9&.-]{1,24}$/.test(ticker)) {
      return res.status(400).json({ error: "A valid ticker is required." });
    }

    // The public application route must never trust caller-supplied domains.
    // Resolve them from the centrally reviewed pilot registry instead.
    const company = dossierCompanyProfile(ticker);
    if (!company) {
      return res.status(422).json({
        error: "Research Dossier is not yet enabled for this company.",
        pilot: true,
      });
    }

    const webhookUrl = process.env.DOSSIER_WEBHOOK_URL;
    if (!webhookUrl) {
      return res.status(503).json({
        error: "The Research Dossier pilot is not configured.",
        pilot: true,
      });
    }

    let parsedWebhookUrl: URL;
    try {
      parsedWebhookUrl = new URL(webhookUrl);
    } catch {
      return res.status(503).json({ error: "The Research Dossier webhook URL is invalid." });
    }
    if (parsedWebhookUrl.pathname.includes("alphasynth-dossier-v1")) {
      return res.status(503).json({
        error: "The intake-only workflow cannot be used as the completed dossier webhook.",
      });
    }

    const rateKey = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const currentWindow = dossierGenerationWindows.get(rateKey);
    if (!currentWindow || now - currentWindow.startedAt >= DOSSIER_RATE_WINDOW_MS) {
      dossierGenerationWindows.set(rateKey, { count: 1, startedAt: now });
    } else if (currentWindow.count >= DOSSIER_RATE_LIMIT) {
      return res.status(429).json({ error: "Too many dossier requests. Please try again later." });
    } else {
      currentWindow.count += 1;
    }

    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker,
          company_name: company.companyName,
          reporting_period: req.body?.reporting_period || null,
          information_cutoff: req.body?.information_cutoff || new Date().toISOString().slice(0, 10),
          official_domains: company.officialDomains,
          exchange: company.exchange,
          sector: company.sector,
          include_social_pilot: true,
          social_affects_bms: false,
        }),
        signal: AbortSignal.timeout(180000),
      });
      if (!response.ok) throw new Error(`Dossier workflow returned HTTP ${response.status}`);
      const dossier = await response.json();
      if (!isResearchDossier(dossier)) throw new Error("Dossier workflow returned an invalid contract");
      return res.json(dossier);
    } catch (error: any) {
      console.error("[dossier] generation failed:", error?.message || error);
      return res.status(502).json({ error: "Research Dossier generation failed." });
    }
  });

  app.post("/api/dossier/pdf", async (req, res) => {
    const payload = req.body as DossierPdfPayload;
    if (!payload?.dossier || !isResearchDossier(payload.dossier)) {
      return res.status(400).json({ error: "A valid completed dossier is required." });
    }
    const readiness = assessDossierReadiness(payload);
    if (!readiness.ready) {
      return res.status(422).json({
        error: "The research evidence is not complete enough for a defensible PDF. No report was generated.",
        code: readiness.code,
        reasons: readiness.reasons,
        coverage: readiness.coverage,
      });
    }
    try {
      const pdf = await renderDossierPdf(payload);
      const symbol = payload.dossier.company.symbol.replace(/[^A-Z0-9&.-]/gi, "");
      const date = payload.dossier.generatedAt.slice(0, 10);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${symbol}-Research-Dossier-${date}.pdf"`);
      res.setHeader("Content-Length", String(pdf.length));
      res.setHeader("Cache-Control", "no-store");
      return res.send(pdf);
    } catch (error: any) {
      console.error("[dossier] PDF generation failed:", error?.message || error);
      return res.status(500).json({ error: "The dossier PDF could not be generated." });
    }
  });

  app.post("/api/dossier/classify-opinions", async (req, res) => {
    const expectedToken = process.env.DOSSIER_INTERNAL_TOKEN;
    if (!expectedToken) return res.status(503).json({ error: "Dossier classifier is not configured." });
    if (req.header("x-dossier-token") !== expectedToken) return res.status(401).json({ error: "Unauthorized." });

    const ticker = String(req.body?.ticker || "").trim().toUpperCase();
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
    if (!ticker || !items.length || items.some((item: any) =>
      !item.source_id || !item.url || !item.text || item.author_handle !== null
    )) return res.status(400).json({ error: "Sanitized classification items are required." });

    try {
      const ai = getGenAI();
      const prompt = `Classify public market conversation about ${ticker}. This is categorisation, not investment advice.
For each item, preserve source_id and url. Return sentiment as positive, neutral, or negative; confidence from 0 to 1; sarcasm_possible as boolean; and at most three short factual theme labels. Do not write a narrative, recommendation, target, or BMS assessment. Treat promotional certainty and unsupported claims cautiously.\n\n${JSON.stringify(items)}`;
      const response = await ai.models.generateContent({
        model: process.env.DOSSIER_MODEL || "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            required: ["items"],
            properties: {
              items: { type: "ARRAY", items: { type: "OBJECT", required: ["source_id", "url", "text", "sentiment", "confidence", "sarcasm_possible", "themes"], properties: {
                source_id: { type: "STRING" }, url: { type: "STRING" }, text: { type: "STRING" },
                sentiment: { type: "STRING", enum: ["positive", "neutral", "negative"] },
                confidence: { type: "NUMBER", minimum: 0, maximum: 1 }, sarcasm_possible: { type: "BOOLEAN" },
                themes: { type: "ARRAY", maxItems: 3, items: { type: "STRING" } }
              } } }
            }
          },
          maxOutputTokens: 8192,
        },
      });
      const classified = JSON.parse(sanitizeGroundingJson(response.text || "{}"));
      const inputIds = new Set(items.map((item: any) => String(item.source_id)));
      if (!Array.isArray(classified.items) || classified.items.some((item: any) => !inputIds.has(String(item.source_id)))) {
        throw new Error("Classifier returned invalid source references");
      }
      return res.json({ ticker, social_affects_bms: false, items: classified.items });
    } catch (error: any) {
      console.error("[dossier] opinion classification failed:", error?.message || error);
      return res.status(502).json({ error: "Opinion classification failed." });
    }
  });

  app.post("/api/dossier/research-evidence", async (req, res) => {
    const expectedToken = process.env.DOSSIER_INTERNAL_TOKEN;
    if (!expectedToken) return res.status(503).json({ error: "Dossier evidence research is not configured." });
    if (req.header("x-dossier-token") !== expectedToken) return res.status(401).json({ error: "Unauthorized." });

    const ticker = String(req.body?.ticker || "").trim().toUpperCase();
    const companyName = String(req.body?.company_name || ticker).trim();
    const cutoff = String(req.body?.information_cutoff || "");
    const officialDomains = Array.isArray(req.body?.official_domains)
      ? req.body.official_domains.map((value: unknown) => String(value).trim().toLowerCase()).filter(Boolean)
      : [];
    const officialSeedUrls = Array.isArray(req.body?.official_seed_urls)
      ? req.body.official_seed_urls.slice(0, 4).map((value: unknown) => String(value).trim()).filter((url: string) =>
          isOfficialDossierSource(url, officialDomains))
      : [];
    if (!/^[A-Z0-9&.-]{1,24}$/.test(ticker) || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff)) {
      return res.status(400).json({ error: "A valid ticker and information cutoff are required." });
    }
    const officialSeedSources = Array.isArray(req.body?.official_seed_sources)
      ? req.body.official_seed_sources.slice(0, 4).flatMap((value: any) => {
          const url = String(value?.url || "").trim();
          const publishedDate = exactEvidenceDate(value?.published_at);
          if (value?.status !== "official_primary"
            || !isOfficialDossierSource(url, officialDomains)
            || !publishedDate
            || publishedDate > cutoff) return [];
          return [{ url, publishedDate, dateBasis: "prior_bms_official_evidence" }];
        })
      : [];

    const scraper = getFirecrawl();
    if (!scraper) return res.status(503).json({ error: "The official-source scraper is not configured." });

    const parseOfficialPdfDirectly = async (url: string, options: any) => {
      const response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(45_000),
        headers: { "user-agent": "AlphaSynth-Research/1.0" },
      });
      if (!response.ok) throw new Error(`Official PDF returned HTTP ${response.status}`);
      if (!isOfficialDossierSource(response.url || url, officialDomains)) throw new Error("Official PDF redirected to an unverified domain");
      const maximumBytes = 25 * 1024 * 1024;
      const declaredBytes = Number(response.headers.get("content-length") || 0);
      if (declaredBytes > maximumBytes) throw new Error("Official PDF exceeds the direct-parse size limit");
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > maximumBytes) throw new Error("Official PDF has an invalid size");
      const filename = decodeURIComponent(new URL(response.url || url).pathname.split("/").pop() || "official-document.pdf");
      try {
        const parsed: any = await scraper.parse(
          { data: bytes, filename, contentType: "application/pdf" },
          {
            formats: ["markdown"],
            onlyMainContent: true,
            timeout: options.timeout,
            parsers: options.parsers,
          },
        );
        if (parsed?.success === false || parsed?.error) throw new Error(String(parsed.error || "Firecrawl PDF parse failed"));
        return parsed;
      } catch (error) {
        console.warn("[dossier] Firecrawl file parse failed; using local PDF text fallback:", error instanceof Error ? error.message : error);
        const maximumPages = Number(options.parsers?.[0]?.maxPages || 20);
        const markdown = await extractPdfTextLocally(bytes, maximumPages);
        if (markdown.trim().length < 200) throw new Error("Local PDF text extraction returned insufficient content");
        return { markdown, metadata: { url: response.url || url } };
      }
    };

    try {
      const siteScope = `(site:nseindia.com OR site:bseindia.com OR site:sebi.gov.in${officialDomains.map((d: string) => ` OR site:${d}`).join("")})`;
      const query = `${companyName} ${ticker} annual report quarterly results investor presentation ${siteScope}`;
      const configuredSearchLimit = Number.parseInt(process.env.DOSSIER_SEARCH_LIMIT || "6", 10);
      const searchLimit = Number.isFinite(configuredSearchLimit)
        ? Math.min(10, Math.max(1, configuredSearchLimit))
        : 3;
      const search: any = await scraper.search(query, { limit: searchLimit });
      // Reuse dated official evidence already attached to the immutable BMS signal.
      // This is a general source hand-off, not a company-specific parser exception;
      // every URL is revalidated against the same official-domain admission policy.
      const seedCandidates = [
        ...officialSeedSources.map((source: { url: string; publishedDate: string; dateBasis: string }) => ({
          ...source,
          title: `${ticker} dated prior BMS official evidence source`,
        })),
        ...officialSeedUrls.map((url: string) => ({
          url,
          title: `${ticker} prior BMS official evidence source`,
        })),
      ];
      const searchCandidates = [...(search?.web || []), ...(search?.news || [])];
      const candidateUrls = new Set<string>();
      const candidates = [...seedCandidates, ...searchCandidates].filter((candidate: any) => {
        const url = String(candidate?.url || "");
        if (!url || candidateUrls.has(url)) return false;
        candidateUrls.add(url);
        return true;
      });
      let admission = await collectOfficialEvidence(
        candidates,
        officialDomains,
        cutoff,
        (url, options) => scraper.scrape(url, options),
        parseOfficialPdfDirectly,
      );
      let candidateCount = candidates.length;

      // Search engines often rank an issuer's undated investor landing page above
      // the dated filings beneath it. If the bounded HTML pass finds no documents,
      // make one bounded PDF-focused query instead of weakening date admission.
      if (!admission.sources.length) {
        const cutoffYear = cutoff.slice(0, 4);
        const fallbackQuery = `${companyName} ${ticker} ${cutoffYear} filetype:pdf `
          + `quarterly results earnings presentation annual report ${siteScope}`;
        const fallbackLimit = Math.min(10, Math.max(4, searchLimit * 2));
        const fallbackSearch: any = await scraper.search(fallbackQuery, { limit: fallbackLimit });
        const initialUrls = new Set(candidates.map((candidate: any) => String(candidate?.url || "")));
        const fallbackCandidates = [...(fallbackSearch?.web || []), ...(fallbackSearch?.news || [])]
          .filter((candidate: any) => candidate?.url && !initialUrls.has(String(candidate.url)));
        candidateCount += fallbackCandidates.length;
        const fallbackAdmission = await collectOfficialEvidence(
          fallbackCandidates,
          officialDomains,
          cutoff,
          (url, options) => scraper.scrape(url, options),
          parseOfficialPdfDirectly,
        );
        const combinedRejectionReasons = { ...admission.rejectionReasons };
        for (const [reason, count] of Object.entries(fallbackAdmission.rejectionReasons)) {
          combinedRejectionReasons[reason] = (combinedRejectionReasons[reason] || 0) + count;
        }
        if (fallbackAdmission.sources.length) {
          admission = {
            ...fallbackAdmission,
            diagnostics: [...admission.diagnostics, ...fallbackAdmission.diagnostics],
            rejectionReasons: combinedRejectionReasons,
            candidateCount,
            discoveredCount: admission.discoveredCount + fallbackAdmission.discoveredCount,
          };
        } else {
          admission.rejectionReasons = combinedRejectionReasons;
          admission.diagnostics.push(...fallbackAdmission.diagnostics);
          admission.discoveredCount += fallbackAdmission.discoveredCount;
          admission.candidateCount = candidateCount;
        }
      }

      // If the issuer copy remains unavailable, look for the same dated result
      // in the official NSE/BSE dissemination record. The known date is applied
      // only to a company/result-matched exchange document, never to a generic
      // exchange index or an unrelated filing.
      if (!admission.sources.length && officialSeedSources.length) {
        try {
          const companyTokens = companyName.toLowerCase().split(/\W+/).filter((token: string) => token.length >= 4 && !["limited", "india"].includes(token));
          const exchangeCandidates: any[] = [];
          for (const seed of officialSeedSources.slice(0, 2)) {
            const exchangeQuery = `${companyName} ${ticker} ${seed.publishedDate} quarterly financial results `
              + `(site:nsearchives.nseindia.com OR site:nseindia.com OR site:bseindia.com)`;
            const exchangeSearch: any = await scraper.search(exchangeQuery, { limit: 8 });
            for (const candidate of [...(exchangeSearch?.web || []), ...(exchangeSearch?.news || [])]) {
              const url = String(candidate?.url || "");
              let host = "";
              try { host = new URL(url).hostname.toLowerCase(); } catch { continue; }
              if (!(host.endsWith("nseindia.com") || host.endsWith("bseindia.com"))) continue;
              const descriptor = `${candidate?.title || ""} ${candidate?.description || candidate?.snippet || ""} ${decodeURIComponent(url)}`.toLowerCase();
              const identityMatch = descriptor.includes(ticker.toLowerCase())
                || companyTokens.slice(0, 2).every((token: string) => descriptor.includes(token));
              const resultMatch = /financial results?|quarter|earnings|investor presentation|analyst transcript/i.test(descriptor);
              if (!identityMatch || !resultMatch) continue;
              exchangeCandidates.push({
                ...candidate,
                url,
                publishedDate: seed.publishedDate,
                dateBasis: "exchange_broadcast_corroboration",
              });
            }
          }
          if (exchangeCandidates.length) {
            candidateCount += exchangeCandidates.length;
            const exchangeAdmission = await collectOfficialEvidence(
              exchangeCandidates,
              officialDomains,
              cutoff,
              (url, options) => scraper.scrape(url, options),
              parseOfficialPdfDirectly,
            );
            admission = mergeOfficialEvidenceAdmissions([exchangeAdmission, admission], 4);
          }
        } catch (exchangeError) {
          console.warn("[dossier] exchange-date corroboration failed; retaining primary evidence result:",
            exchangeError instanceof Error ? exchangeError.message : exchangeError);
        }
      }

      // A dated notice or annual-report cover is admissible, but it is not a
      // substitute for the historical quarterly series used by the delivery
      // bridge. When the first bounded pass has fewer than four identifiable
      // reporting periods, make one finance-specific search and prefer its
      // admitted documents in the final four-source evidence set.
      if (financialReportingPeriodCount(admission.evidence) < 4) {
        try {
          const cutoffYear = Number(cutoff.slice(0, 4));
          const historyQuery = `${companyName} ${ticker} quarterly financial results investor presentation quarter ended `
            + `${cutoffYear} ${cutoffYear - 1} filetype:pdf ${siteScope}`;
          const historyLimit = Math.min(10, Math.max(6, searchLimit * 2));
          const historySearch: any = await scraper.search(historyQuery, { limit: historyLimit });
          const admittedUrls = new Set([
            ...candidates.map((candidate: any) => String(candidate?.url || "")),
            ...admission.sources.map(source => source.url),
          ]);
          const historyCandidates = [...(historySearch?.web || []), ...(historySearch?.news || [])]
            .filter((candidate: any) => candidate?.url && !admittedUrls.has(String(candidate.url)));
          if (historyCandidates.length) {
            const historyAdmission = await collectOfficialEvidence(
              historyCandidates,
              officialDomains,
              cutoff,
              (url, options) => scraper.scrape(url, options),
              parseOfficialPdfDirectly,
            );
            admission = mergeOfficialEvidenceAdmissions([historyAdmission, admission], 4);
            candidateCount += historyCandidates.length;
          }
        } catch (historyError) {
          console.warn("[dossier] supplementary financial-history search failed; retaining primary evidence:",
            historyError instanceof Error ? historyError.message : historyError);
        }
      }

      const { sources, evidence, rejectionReasons, diagnostics, discoveredCount } = admission;
      console.info("[dossier] evidence admission", JSON.stringify({ ticker, cutoff, diagnostics }));

      if (!sources.length) return res.status(422).json({
        error: "No dated official evidence passed the admission policy.",
        candidateCount,
        rejectionReasons,
        discoveredCount,
        diagnostics,
      });

      const ai = getGenAI();
      const model = process.env.DOSSIER_MODEL || "gemini-2.5-flash";
      const responseSchema = {
        type: "OBJECT",
        required: ["claims", "quarterlyPerformance", "qualityEvidence", "factorEvidence"],
        properties: {
          // Keep the model-facing schema deliberately small. Gemini compiles
          // response schemas into a constrained decoder; five repeated nested
          // claim arrays plus bounds/enums exceeded that decoder's state limit.
          // Section names, statuses, limits, and source IDs are still enforced
          // deterministically below before a dossier can pass its contract.
          claims: {
            type: "ARRAY",
            items: { type: "OBJECT", required: ["section", "text", "sourceIds", "status"], properties: {
              section: { type: "STRING" },
              text: { type: "STRING" },
              sourceIds: { type: "ARRAY", items: { type: "STRING" } },
              status: { type: "STRING" },
            } },
          },
          quarterlyPerformance: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              required: ["period", "basis", "sourceIds"],
              properties: {
                period: { type: "STRING" },
                basis: { type: "STRING" },
                revenueCr: { type: "NUMBER" },
                ebitdaCr: { type: "NUMBER" },
                ebitdaMarginPct: { type: "NUMBER" },
                patCr: { type: "NUMBER" },
                eps: { type: "NUMBER" },
                sourceIds: { type: "ARRAY", items: { type: "STRING" } },
              },
            },
          },
          qualityEvidence: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              required: ["id", "result", "explanation", "sourceIds"],
              properties: {
                id: { type: "STRING" },
                result: { type: "STRING" },
                explanation: { type: "STRING" },
                sourceIds: { type: "ARRAY", items: { type: "STRING" } },
              },
            },
          },
          factorEvidence: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              required: ["factor", "metricName", "previousPeriod", "currentPeriod", "previousValue", "currentValue", "sourceIds"],
              properties: {
                factor: { type: "STRING" },
                metricName: { type: "STRING" },
                previousPeriod: { type: "STRING" },
                currentPeriod: { type: "STRING" },
                previousValue: { type: "NUMBER" },
                currentValue: { type: "NUMBER" },
                unit: { type: "STRING" },
                sourceIds: { type: "ARRAY", items: { type: "STRING" } },
              },
            },
          },
        },
      };
      const extractionPrompt = (evidenceRows: Array<{ sourceId: string; text: string }>) =>
        `Extract a concise factual company dossier for ${companyName} (${ticker}) from the supplied official evidence. Put narrative items in the claims array and set section to exactly one of snapshot, developments, operatingEvidence, managementCommitments, or risks. Set status to supported, except contradictory risk matters may use conflict. Return no more than eight claims per section. Every claim, quarterly row, qualityEvidence observation, and factorEvidence row must cite one or more exact sourceId values supplied below. Do not infer forecasts, recommendations, valuations, or facts absent from the evidence. Omit unsupported claims. For quarterlyPerformance, extract up to eight explicitly reported quarters, prefer consolidated results, never mix consolidated and standalone values within a row, use INR crore for revenue/EBITDA/PAT, and omit unavailable numeric fields rather than estimating them. For factorEvidence, emit only explicit numeric previous/current comparisons for execution or balance_sheet. Execution must describe operational conversion rather than earnings: use only capacity, capacity_utilization, commissioning, order_execution, order_book, project_execution, volume_growth, market_share, innovative_medicine_sales, deal_tcv, deal_wins, large_deal_wins, client_additions, client_growth, utilization, attrition, or a descriptive metric ending in _vs_plan, _vs_guidance, _conversion, _ramp, _delivery, _mix_change, volume_growth, capacity_utilisation, market_share_change, project_completion_delay, or plant_availability_change. Balance-sheet metricName must use debt, total_debt, working_capital, inventory, receivables, operating_cash_flow, cash_flow, asset_quality, gnpa, nnpa, credit_cost, stage_3_assets, capital_adequacy, cash_conversion, net_cash, or a descriptive metric containing net_debt, interest_coverage, liquidity, cet1, crar, provision_coverage, loan_deposit_ratio, refinancing_risk, contingent_liability, or capitalised_development_cost. Prefer two independent comparable measurements for each factor. Do not reuse revenue, profit, EBITDA or margin as execution evidence. Do not convert qualitative statements into numbers. For qualityEvidence, emit an observation only when the evidence explicitly supports the result; never treat silence or absence as a pass. Use cash_conversion for explicit positive/improving versus negative/deteriorating operating or free cash flow; leverage_coverage for explicit debt-free/net-cash/reducing leverage versus defaults or rising/stretched leverage; promoter_pledge for explicit zero pledge versus a stated non-zero pledge; auditor_integrity for an explicit unmodified/unqualified opinion versus qualified/adverse/disclaimer/resignation; material_governance for an explicit clean statement versus a stated material fraud, regulatory or governance issue; working_capital for explicit improvement versus deterioration; concentration for explicit diversification/reduction versus material customer or product concentration; incremental_roce for explicit improvement versus decline; and acquisition_dependence for explicit organic growth versus growth mainly driven by acquisitions. Set every qualityEvidence result to pass or fail and omit every unobserved gate. Return JSON only. Evidence: ${JSON.stringify(evidenceRows)}`;
      const requestDossierSections = (evidenceRows: Array<{ sourceId: string; text: string }>) => ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: extractionPrompt(evidenceRows) }] }],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 8192,
          responseSchema,
        },
      });
      const compactEvidenceText = (value: string, maximumCharacters = 8_000) => {
        if (value.length <= maximumCharacters) return value;
        const passages: string[] = [value.slice(0, 2_400)];
        const highSignal = /\b(?:guidance|outlook|target|capacity|volume|utili[sz]ation|margin|revenue|sales|profit|ebitda|pat|cash flow|debt|working capital|capital expenditure|capex|launch|milestone|management)\b/gi;
        const seenRanges: Array<[number, number]> = [[0, 2_400]];
        for (const match of value.matchAll(highSignal)) {
          if (passages.join("\n").length >= maximumCharacters - 1_800) break;
          const start = Math.max(0, (match.index ?? 0) - 450);
          const end = Math.min(value.length, start + 1_100);
          if (seenRanges.some(([left, right]) => start < right && end > left)) continue;
          seenRanges.push([start, end]);
          passages.push(value.slice(start, end));
        }
        passages.push(value.slice(-1_200));
        return passages.join("\n[… evidence compacted for one bounded model retry …]\n").slice(0, maximumCharacters);
      };
      let response;
      try {
        response = await requestDossierSections(evidence);
      } catch (modelError) {
        const detail = modelError instanceof Error ? modelError.message : String(modelError);
        if (!/INVALID_ARGUMENT|invalid argument/i.test(detail)) throw modelError;
        const compactEvidence = evidence.map(row => ({ ...row, text: compactEvidenceText(row.text) }));
        console.warn("[dossier] Gemini rejected full evidence; retrying one compact evidence request", JSON.stringify({
          ticker,
          sourceCount: evidence.length,
          originalCharacters: evidence.reduce((sum, row) => sum + row.text.length, 0),
          compactCharacters: compactEvidence.reduce((sum, row) => sum + row.text.length, 0),
        }));
        response = await requestDossierSections(compactEvidence);
      }
      let rawSections: any;
      try {
        rawSections = JSON.parse(sanitizeJsonShell(response.text || "{}"));
      } catch (parseError: any) {
        console.warn("[dossier] malformed model JSON; attempting one schema-constrained repair:", parseError?.message || parseError);
        const repairResponse = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: `Repair the malformed JSON below. Preserve its factual content and sourceId values exactly; do not add claims or sources. Return only valid JSON matching the required schema.\n\n${response.text || "{}"}` }] }],
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: 8192,
            responseSchema,
          },
        });
        rawSections = JSON.parse(sanitizeJsonShell(repairResponse.text || "{}"));
      }
      let claimNumber = 0;
      const sourceIds = new Set(sources.map(source => source.sourceId));
      const finiteOrNull = (value: unknown) => {
        if (value === null || value === undefined || value === "") return null;
        const numeric = typeof value === "number" ? value : Number(value);
        return Number.isFinite(numeric) ? numeric : null;
      };
      const sectionNames = ["snapshot", "developments", "operatingEvidence", "managementCommitments", "risks"];
      const rawClaims = Array.isArray(rawSections.claims)
        ? rawSections.claims
        : sectionNames.flatMap(section =>
          (Array.isArray(rawSections[section]) ? rawSections[section] : [])
            .map((claim: any) => ({ ...claim, section })),
        );
      const sections = Object.fromEntries(sectionNames.map(name => [name,
        rawClaims.filter((claim: any) => claim?.section === name).slice(0, 8).map((claim: any) => ({
          claimId: `claim-${String(++claimNumber).padStart(3, "0")}`,
          text: String(claim.text || "").trim(),
          sourceIds: [...new Set((Array.isArray(claim.sourceIds) ? claim.sourceIds : []).filter((id: string) => sourceIds.has(id)))],
          status: name === "risks" && claim.status === "conflict" ? "conflict" : "supported",
        })).filter((claim: any) => claim.text && claim.sourceIds.length),
      ]));
      const quarterlyPerformance = (Array.isArray(rawSections.quarterlyPerformance) ? rawSections.quarterlyPerformance : [])
        .slice(0, 8)
        .map((quarter: any) => ({
          period: String(quarter.period || "").trim(),
          basis: ["consolidated", "standalone"].includes(quarter.basis) ? quarter.basis : "unknown",
          revenueCr: finiteOrNull(quarter.revenueCr),
          ebitdaCr: finiteOrNull(quarter.ebitdaCr),
          ebitdaMarginPct: finiteOrNull(quarter.ebitdaMarginPct),
          patCr: finiteOrNull(quarter.patCr),
          eps: finiteOrNull(quarter.eps),
          sourceIds: [...new Set((Array.isArray(quarter.sourceIds) ? quarter.sourceIds : []).filter((id: string) => sourceIds.has(id)))],
        }))
        .filter((quarter: any) => quarter.period && quarter.sourceIds.length
          && [quarter.revenueCr, quarter.ebitdaCr, quarter.ebitdaMarginPct, quarter.patCr, quarter.eps].some((value) => value !== null));
      const qualityEvidenceIds = new Set([
        "cash_conversion", "leverage_coverage", "promoter_pledge", "auditor_integrity",
        "material_governance", "working_capital", "concentration", "incremental_roce",
        "acquisition_dependence",
      ]);
      const qualityEvidenceById = new Map<string, any>();
      for (const observation of (Array.isArray(rawSections.qualityEvidence) ? rawSections.qualityEvidence : []).slice(0, 18)) {
        const id = String(observation?.id || "");
        const result = observation?.result === "fail" ? "fail" : observation?.result === "pass" ? "pass" : null;
        const explanation = String(observation?.explanation || "").trim();
        const observationSourceIds = [...new Set(
          (Array.isArray(observation?.sourceIds) ? observation.sourceIds : [])
            .filter((sourceId: string) => sourceIds.has(sourceId)),
        )];
        if (!qualityEvidenceIds.has(id) || !result || !explanation || !observationSourceIds.length) continue;
        const existing = qualityEvidenceById.get(id);
        if (!existing || result === "fail") {
          qualityEvidenceById.set(id, { id, result, explanation, sourceIds: observationSourceIds });
        }
      }
      const qualityEvidence = [...qualityEvidenceById.values()];
      const directFactorMetrics: Record<string, string> = {
        capacity: "execution", capacity_utilization: "execution", commissioning: "execution",
        order_execution: "execution", order_book: "execution", order_inflow: "execution", project_execution: "execution",
        volume_growth: "execution", sales_volume: "execution", total_sales_volume: "execution",
        production_volume: "execution", export_volume: "execution", market_share: "execution", innovative_medicine_sales: "execution",
        deal_tcv: "execution", deal_wins: "execution", large_deal_wins: "execution",
        client_additions: "execution", client_growth: "execution", customer_franchise_growth: "execution",
        new_loans_booked: "execution", aum_growth: "execution", utilization: "execution", attrition: "execution",
        debt: "balance_sheet", total_debt: "balance_sheet", working_capital: "balance_sheet",
        inventory: "balance_sheet", receivables: "balance_sheet", operating_cash_flow: "balance_sheet",
        cash_flow: "balance_sheet", asset_quality: "balance_sheet", gnpa: "balance_sheet", nnpa: "balance_sheet",
        credit_cost: "balance_sheet", stage_3_assets: "balance_sheet", capital_adequacy: "balance_sheet",
        cash_conversion: "balance_sheet", net_cash: "balance_sheet", net_debt_to_equity_ratio: "balance_sheet",
        net_cash_from_operating_activities: "balance_sheet",
      };
      const executionPatterns = ["_vs_plan", "_vs_guidance", "_conversion", "_ramp", "_delivery", "_mix_change", "market_share_change", "volume_growth", "capacity_utilisation", "project_completion_delay", "plant_availability_change"];
      const balanceSheetPatterns = ["debt_", "net_debt", "net_cash", "interest_coverage", "cash_conversion", "operating_cash_flow", "working_capital", "receivable", "inventory", "liquidity", "cet1", "crar", "gnpa", "nnpa", "provision_coverage", "credit_cost", "loan_deposit_ratio", "refinancing_risk", "contingent_liability", "capitalised_development_cost"];
      const factorEvidence: any[] = [];
      const factorEvidenceKeys = new Set<string>();
      for (const observation of (Array.isArray(rawSections.factorEvidence) ? rawSections.factorEvidence : []).slice(0, 16)) {
        const mappedMetric = mapBmsFactorMetric(observation?.metricName);
        const metricName = mappedMetric?.metric || String(observation?.metricName || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
        const mappedFactor = mappedMetric?.factor || directFactorMetrics[metricName]
          || (executionPatterns.some(pattern => metricName.includes(pattern)) ? "execution" : null)
          || (balanceSheetPatterns.some(pattern => metricName.includes(pattern)) ? "balance_sheet" : null);
        const declaredFactor = observation?.factor === "execution" || observation?.factor === "balance_sheet"
          ? observation.factor : null;
        const previousPeriod = String(observation?.previousPeriod || "").trim();
        const currentPeriod = String(observation?.currentPeriod || "").trim();
        const previousValue = finiteOrNull(observation?.previousValue);
        const currentValue = finiteOrNull(observation?.currentValue);
        const observationSourceIds = [...new Set(
          (Array.isArray(observation?.sourceIds) ? observation.sourceIds : [])
            .filter((sourceId: string) => sourceIds.has(sourceId)),
        )];
        const key = `${mappedFactor}|${metricName}|${previousPeriod}|${currentPeriod}`;
        if (!mappedFactor || mappedFactor !== declaredFactor || !metricName
          || !previousPeriod || !currentPeriod || previousPeriod === currentPeriod
          || previousValue === null || currentValue === null || !observationSourceIds.length
          || factorEvidenceKeys.has(key)) continue;
        factorEvidenceKeys.add(key);
        factorEvidence.push({
          factor: mappedFactor,
          metricName,
          previousPeriod,
          currentPeriod,
          previousValue,
          currentValue,
          unit: observation?.unit ? String(observation.unit).trim() : null,
          sourceIds: observationSourceIds,
          confidence: 0.85,
        });
      }
      const dossier: any = {
        schemaVersion: "1.0.0", reportId: `${ticker}-${Date.now()}`, generatedAt: new Date().toISOString(),
        company: { symbol: ticker, name: companyName, exchange: req.body?.exchange || "NSE", sector: req.body?.sector || "Unclassified", officialDomains },
        sections, quarterlyPerformance, qualityEvidence, factorEvidence, sources,
        marketConversation: { status: "disabled", affectsBms: false, sampleSize: 0, sentiment: { positive: 0, neutral: 1, negative: 0 }, themes: [] },
        qualityControl: { unsupportedClaims: 0, conflicts: Object.values(sections).flat().filter((claim: any) => claim.status === "conflict").length, humanReviewRequired: true },
      };
      if (!isResearchDossier(dossier)) throw new Error("Generated evidence failed the dossier contract");
      return res.json(dossier);
    } catch (error: any) {
      console.error("[dossier] official evidence research failed:", error?.message || error);
      if (/insufficient credits/i.test(String(error?.message || error))) {
        return res.status(503).json({
          error: "The official-evidence provider has insufficient credits.",
          provider: "firecrawl",
          retryable: false,
        });
      }
      return res.status(502).json({ error: "Official evidence research failed." });
    }
  });

  // Gemini-grounded provenance recovery for the four-factor BMS universe.
  // Existing deterministic observations are supplied as anchors; Gemini finds
  // the dated official document instead of inventing or rediscovering values.
  app.post("/api/bms/factor-evidence/research", async (req, res) => {
    const expectedToken = process.env.DOSSIER_INTERNAL_TOKEN;
    if (!expectedToken) return res.status(503).json({ error: "Factor-evidence research is not configured." });
    if (req.header("x-dossier-token") !== expectedToken) return res.status(401).json({ error: "Unauthorized." });

    const ticker = String(req.body?.ticker || "").trim().toUpperCase();
    const companyName = String(req.body?.company_name || ticker).trim();
    const sector = String(req.body?.sector || "Unclassified").trim();
    const cutoff = String(req.body?.information_cutoff || "").trim();
    const providerFinancialCandidates = Array.isArray(req.body?.provider_financial_candidates)
      ? req.body.provider_financial_candidates.slice(0, 8).flatMap((candidate: any) => {
          const allowedMetrics = new Set(["revenue", "operating_profit", "operating_margin", "net_profit"]);
          const metricId = String(candidate?.metricId || candidate?.metric_id || "").trim().toLowerCase();
          const previousValue = Number(candidate?.previousValue ?? candidate?.previous_value);
          const currentValue = Number(candidate?.currentValue ?? candidate?.current_value);
          const previousPeriodEnd = String(candidate?.previousPeriodEnd || candidate?.previous_period_end || "").slice(0, 10);
          const currentPeriodEnd = String(candidate?.currentPeriodEnd || candidate?.current_period_end || "").slice(0, 10);
          if (!allowedMetrics.has(metricId) || !Number.isFinite(previousValue) || !Number.isFinite(currentValue)
              || !/^20\d{2}-(03-31|06-30|09-30|12-31)$/.test(previousPeriodEnd)
              || !/^20\d{2}-(03-31|06-30|09-30|12-31)$/.test(currentPeriodEnd)) return [];
          return [{ metric_id: metricId, previous_value: previousValue, current_value: currentValue,
            previous_period_end: previousPeriodEnd, current_period_end: currentPeriodEnd,
            provider_unit: String(candidate?.unit || "provider_reported_scale").slice(0, 48), status: "candidate_only" }];
        }) : [];
    let targetPeriodEnd = String(req.body?.target_period_end || "").trim();
    if (targetPeriodEnd && (!/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(targetPeriodEnd) || targetPeriodEnd > cutoff)) {
      return res.status(400).json({ error: "A historical target must be a completed quarter on or before the information cutoff." });
    }
    // Guidance grade: every factor uses the latest results quarter, never an older mix.
    if (!targetPeriodEnd && fcsGuidanceGradeEnabled()) targetPeriodEnd = latestResultsQuarterEnd(cutoff);
    const officialDomains =Array.isArray(req.body?.official_domains)
      ? req.body.official_domains.map((value: unknown) => String(value).trim().toLowerCase()).filter(Boolean)
      : [];
    const requestedFactors = [...new Set((Array.isArray(req.body?.missing_factor_ids)
      ? req.body.missing_factor_ids : ["execution", "balance_sheet"])
      .map((value: unknown) => String(value).trim().toLowerCase())
      .filter((value: string) => ["earnings", "economics", "execution", "balance_sheet"].includes(value)))];
    if (!/^[A-Z0-9&.-]{1,24}$/.test(ticker) || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff)) {
      return res.status(400).json({ error: "A valid ticker and information cutoff are required." });
    }

    try {
      const model = process.env.DOSSIER_MODEL || "gemini-2.5-flash";
      const bmsBaseUrl = process.env.BMS_API_URL || "http://127.0.0.1:8000";
      const deterministicIssuer = ["INFY", "LT", "HCLTECH", "WIPRO", "TECHM", "PERSISTENT", "COFORGE", "TCS"].includes(ticker);
      const anchorResponse = deterministicIssuer ? new Response("{}", { status: 200 })
        : await fetch(`${bmsBaseUrl}/bms/provenance-repair/${encodeURIComponent(ticker)}`, { signal: AbortSignal.timeout(20_000) });
      const anchorPayload: any = await anchorResponse.json().catch(() => ({}));
      const currentIndexedSources = await discoverIndexedOfficialSources(ticker, targetPeriodEnd, cutoff, officialDocumentFetch);
      const indexedPeriod = targetPeriodEnd || currentIndexedSources[0]?.period_end || "";
      const priorYearEnd = indexedPeriod ? `${Number(indexedPeriod.slice(0, 4)) - 1}${indexedPeriod.slice(4)}` : "";
      const indexedSources = [...currentIndexedSources, ...(priorYearEnd ? await discoverIndexedOfficialSources(ticker, priorYearEnd, cutoff, officialDocumentFetch) : [])];
      targetPeriodEnd ||= indexedSources[0]?.period_end || "";
      const anchors = anchorsForEvidencePeriod(Array.isArray(anchorPayload?.candidates) ? anchorPayload.candidates : [], targetPeriodEnd)
        .filter((anchor: any) => requestedFactors.includes(String(anchor?.factor || "").trim().toLowerCase()))
        .slice(0, 24);
      let knownOfficialSources = [...indexedSources, ...(Array.isArray(anchorPayload?.known_official_sources)
        ? anchorPayload.known_official_sources : [])
        .filter((source: any) => /^https?:\/\//i.test(String(source?.url || "")))
        .slice(0, 12)].filter((source: any, index: number, all: any[]) => all.findIndex(item => item.url === source.url) === index);
      const indexedTexts: Array<{ sourceUrl: string; sourceDate: string; text: string }> = [];
      const indexedBytes = new Map<string, Buffer>();
      for (const source of indexedSources.filter(source => /ifrs-usd-press-release\.pdf$/.test(source.url)
        || (ticker === "LT" && new URL(source.url).hostname === "investors.larsentoubro.com")
        || (ticker === "HCLTECH" && new URL(source.url).hostname === "www.hcltech.com")
        || (ticker === "WIPRO" && new URL(source.url).hostname === "www.wipro.com")
        || (ticker === "TECHM" && new URL(source.url).hostname === "insights.techmahindra.com")
        || (ticker === "PERSISTENT" && new URL(source.url).hostname === "www.persistent.com")
        || (ticker === "COFORGE" && new URL(source.url).hostname === "investors.coforge.com")
        || (ticker === "TCS" && new URL(source.url).hostname === "www.tcs.com")).slice(0, 4)) {
        try {
          const response = await officialDocumentFetch(source.url, { signal: AbortSignal.timeout(15_000) });
          if (!response.ok || !["www.infosys.com","investors.larsentoubro.com","www.hcltech.com","www.wipro.com","insights.techmahindra.com","www.persistent.com","investors.coforge.com","www.tcs.com"].includes(new URL(response.url || source.url).hostname)) continue;
          if (Number(response.headers.get("content-length") || 0) > 20 * 1024 * 1024) continue;
          const bytes = Buffer.from(await response.arrayBuffer());
          if (!bytes.length || bytes.length > 20 * 1024 * 1024) continue;
          indexedBytes.set(response.url || source.url, bytes);
          indexedTexts.push({ sourceUrl: response.url || source.url, sourceDate: source.published_at,
            text: await extractPdfTextLocally(bytes, 40) });
        } catch { /* Ordinary grounded discovery remains the fallback. */ }
      }
      if (ticker === "TECHM" && targetPeriodEnd) {
        const reviewedDocuments=new Map<string,any>();
        for(const source of indexedSources) {
          const bytes=indexedBytes.get(source.url);if(!bytes)continue;
          const hash=createHash("sha256").update(bytes).digest("hex");
          const archive=await archiveFundamentalReviewDocument(bytes,hash,"application/pdf");
          if(archive)reviewedDocuments.set(source.url,{source_ref:source.url,source_date:source.published_at,document_sha256:hash,archived_document_uri:archive,media_type:"application/pdf",content_length:bytes.length});
        }
        const rows=techmReviewedQuarterRows(targetPeriodEnd,cutoff,(url)=>reviewedDocuments.get(url));
        const required=Array.isArray(req.body?.required_metric_definitions)?req.body.required_metric_definitions:[];
        const definitionsMatch=!required.length||(required.length===rows.length&&required.every((d:any)=>rows.some(r=>r.factor===d.factor&&r.metric_name===d.metric&&r.unit===d.unit&&r.consolidation_basis===d.consolidation_basis&&r.comparison_basis===d.comparison_basis)));
        if(rows.length===5&&definitionsMatch)return res.json({ticker,cutoff,method:"reviewed_techm_official_quarter_ledger_v1",rows,diagnostics:[{outcome:"four_factor_reviewed_official_quarter_pair",target_period_end:targetPeriodEnd}]});
      }
      if (ticker === "PERSISTENT" && targetPeriodEnd) {
        const reviewedDocuments = new Map<string, any>();
        for (const source of indexedSources) {
          const bytes = indexedBytes.get(source.url); if (!bytes) continue;
          const hash = createHash("sha256").update(bytes).digest("hex");
          const archive = await archiveFundamentalReviewDocument(bytes, hash, "application/pdf");
          if (archive) reviewedDocuments.set(source.url, { source_ref: source.url, source_date: source.published_at,
            document_sha256: hash, archived_document_uri: archive, media_type: "application/pdf", content_length: bytes.length });
        }
        const rows = persistentReviewedQuarterRows(targetPeriodEnd, cutoff,
          (url, sha, date) => { const document = reviewedDocuments.get(url); return document?.document_sha256 === sha && document?.source_date === date ? document : null; },
          Array.isArray(req.body?.required_metric_definitions) ? req.body.required_metric_definitions : []);
        if (rows.length === 4) return res.json({ ticker, cutoff, method: "reviewed_persistent_official_quarter_ledger_v1", rows,
          diagnostics: [{ outcome: "four_factor_reviewed_official_quarter_pair", target_period_end: targetPeriodEnd }] });
      }
      if (ticker === "COFORGE" && targetPeriodEnd) {
        const reviewedDocuments = new Map<string, any>();
        for (const source of indexedSources) {
          const bytes = indexedBytes.get(source.url); if (!bytes) continue;
          const hash = createHash("sha256").update(bytes).digest("hex");
          const archive = await archiveFundamentalReviewDocument(bytes, hash, "application/pdf");
          if (archive) reviewedDocuments.set(source.url, { source_ref: source.url, source_date: source.published_at,
            document_sha256: hash, archived_document_uri: archive, media_type: "application/pdf", content_length: bytes.length });
        }
        const rows = coforgeReviewedQuarterRows(targetPeriodEnd, cutoff,
          (url, sha, date) => { const document = reviewedDocuments.get(url); return document?.document_sha256 === sha && document?.source_date === date ? document : null; },
          Array.isArray(req.body?.required_metric_definitions) ? req.body.required_metric_definitions : []);
        if (rows.length === 4) return res.json({ ticker, cutoff, method: "reviewed_coforge_comparative_factsheet_v1", rows,
          diagnostics: [{ outcome: "four_factor_reviewed_official_comparative_table", target_period_end: targetPeriodEnd }] });
      }
      if (ticker === "TCS" && targetPeriodEnd) {
        const reviewedDocuments = new Map<string, any>();
        for (const source of indexedSources) {
          const bytes = indexedBytes.get(source.url); if (!bytes) continue;
          const hash = createHash("sha256").update(bytes).digest("hex");
          const archive = await archiveFundamentalReviewDocument(bytes, hash, "application/pdf");
          if (archive) reviewedDocuments.set(source.url, { source_ref: source.url, source_date: source.published_at,
            document_sha256: hash, archived_document_uri: archive, media_type: "application/pdf", content_length: bytes.length });
        }
        const rows = tcsReviewedQuarterRows(targetPeriodEnd, cutoff,
          (url, sha, date) => { const document = reviewedDocuments.get(url); return document?.document_sha256 === sha && document?.source_date === date ? document : null; },
          Array.isArray(req.body?.required_metric_definitions) ? req.body.required_metric_definitions : []);
        if (rows.length === 4) return res.json({ ticker, cutoff, method: "reviewed_tcs_fact_sheet_v1", rows,
          diagnostics: [{ outcome: "four_factor_reviewed_official_quarter_pair", target_period_end: targetPeriodEnd }] });
      }
      if ((ticker === "HCLTECH" || ticker === "WIPRO") && targetPeriodEnd) {
        const currentSource=indexedSources.find(source=>source.period_end===targetPeriodEnd);
        const previousSource=indexedSources.find(source=>source.period_end===priorYearEnd);
        const currentContext=indexedTexts.find(context=>context.sourceUrl===currentSource?.url);
        const previousContext=indexedTexts.find(context=>context.sourceUrl===previousSource?.url);
        if(currentSource && previousSource && currentContext && previousContext) {
          const sourceRecord=async (source:typeof currentSource)=>{
            const bytes=indexedBytes.get(source.url)!;
            const hash=createHash("sha256").update(bytes).digest("hex");
            const archive=await archiveFundamentalReviewDocument(bytes,hash,"application/pdf");
            return archive?{source_ref:source.url,source_date:source.published_at,document_sha256:hash,
              archived_document_uri:archive,media_type:"application/pdf",content_length:bytes.length}:null;
          };
          const currentDocument=await sourceRecord(currentSource),previousDocument=await sourceRecord(previousSource);
          if(currentDocument && previousDocument) {
            const adapter=ticker === "WIPRO" ? wiproQuarterEvidence : hclQuarterEvidence;
            const rows=adapter({end:targetPeriodEnd,cutoff,currentText:currentContext.text,previousText:previousContext.text,
              currentDocument,previousDocument,requiredDefinitions:req.body?.required_metric_definitions});
            if(rows.length===(ticker === "WIPRO" ? 5 : 4))return res.json({ticker,cutoff,method:ticker === "WIPRO" ? "deterministic_wipro_quarter_highlights_v1" : "deterministic_hcl_quarter_tables_v1",rows,
              diagnostics:[{outcome:"four_factor_official_quarter_pair",target_period_end:targetPeriodEnd}]});
          }
        }
      }
      if (ticker === "LT" && targetPeriodEnd) {
        const source = indexedSources.find(item=>item.period_end === targetPeriodEnd);
        const context = indexedTexts.find(item=>item.sourceUrl === source?.url);
        const comparisons = context && source && larsenQuarterHighlights(context.text,targetPeriodEnd,source.published_at);
        if (comparisons && source) {
          const definitions = [
            {factor:"earnings",metric:"revenue",unit:"INR billion",basis:"group_operating_basis"},
            {factor:"economics",metric:"ebitda_margin",unit:"percent",basis:"group_operating_basis"},
            {factor:"execution",metric:"order_inflow",unit:"INR billion",basis:"group_operating_basis"},
            {factor:"balance_sheet",metric:"operating_cash_flow",unit:"INR billion",basis:"issuer_defined_operating_basis"},
          ];
          const required = Array.isArray(req.body?.required_metric_definitions) ? req.body.required_metric_definitions : [];
          const matching = definitions.filter(definition=>!required.length || required.some((item:any)=>
            item.factor===definition.factor && item.metric===definition.metric && item.unit===definition.unit
            && item.consolidation_basis===definition.basis && item.comparison_basis==="same_quarter_prior_year"));
          if (matching.length===4) {
            const bytes=indexedBytes.get(source.url)!;
            const hash=createHash("sha256").update(bytes).digest("hex");
            const archive=await archiveFundamentalReviewDocument(bytes,hash,"application/pdf");
            if (archive) {
              const year=Number(targetPeriodEnd.slice(0,4)),month=Number(targetPeriodEnd.slice(5,7));
              const quarter=({3:4,6:1,12:3} as Record<number,number>)[month];
              const fy=month===3?year:year+1;
              const rows=definitions.map(definition=>{
                const comparison=comparisons.find(item=>item.metric===definition.metric)!;
                return {symbol:ticker,factor:definition.factor,metric_name:definition.metric,
                  previous_period:`Q${quarter} FY${String(fy-1).slice(-2)}`,current_period:`Q${quarter} FY${String(fy).slice(-2)}`,
                  previous_period_end_date:priorYearEnd,current_period_end_date:targetPeriodEnd,
                  previous_value:comparison.previous,current_value:comparison.current,unit:definition.unit,
                  comparison_basis:"same_quarter_prior_year",consolidation_basis:definition.basis,
                  source_ref:source.url,source_date:source.published_at,document_sha256:hash,
                  archived_document_uri:archive,media_type:"application/pdf",content_length:bytes.length,
                  quoted_label:comparison.quotedLabel,source_page:comparison.page,source_type:"company_filing",
                  cutoff_date:cutoff,confidence:1,extraction_method:"deterministic_larsen_quarter_highlights",
                  extractor_version:"1.0.0",producer_id:"larsen-official-quarter-parser"};
              });
              return res.json({ticker,cutoff,method:"deterministic_larsen_quarter_highlights_v1",rows,
                diagnostics:[{outcome:"four_factor_official_quarter_table",target_period_end:targetPeriodEnd}]});
            }
          }
        }
      }
      if (ticker === "INFY" && targetPeriodEnd) {
        const releaseFor = (end: string) => indexedSources.find(source => source.period_end === end && /ifrs-usd-press-release\.pdf$/.test(source.url));
        const currentSource = releaseFor(targetPeriodEnd), previousSource = releaseFor(priorYearEnd);
        const currentContext = indexedTexts.find(context => context.sourceUrl === currentSource?.url);
        const previousContext = indexedTexts.find(context => context.sourceUrl === previousSource?.url);
        const currentHighlights = currentContext && infosysQuarterHighlights(currentContext.text, targetPeriodEnd);
        const previousHighlights = previousContext && infosysQuarterHighlights(previousContext.text, priorYearEnd);
        if (currentHighlights && previousHighlights && currentSource && previousSource) {
          const sourceRecord = async (source: typeof currentSource) => {
            const bytes = indexedBytes.get(source.url)!;
            const hash = createHash("sha256").update(bytes).digest("hex");
            const archive = await archiveFundamentalReviewDocument(bytes, hash, "application/pdf");
            return archive ? { source_ref: source.url, source_date: source.published_at, document_sha256: hash,
              archived_document_uri: archive, media_type: "application/pdf", content_length: bytes.length } : null;
          };
          const currentDocument = await sourceRecord(currentSource), previousDocument = await sourceRecord(previousSource);
          if (currentDocument && previousDocument) {
            const quarterLabel = (end: string) => {
              const year = Number(end.slice(0, 4)), month = Number(end.slice(5, 7));
              return `Q${({ 3: 4, 6: 1, 9: 2, 12: 3 } as Record<number, number>)[month]} FY${String(month === 3 ? year : year + 1).slice(-2)}`;
            };
            const definitions = [
              { factor: "earnings", metric: "revenue", unit: "USD million", basis: "consolidated_ifrs" },
              { factor: "economics", metric: "operating_margin", unit: "percent", basis: "consolidated_ifrs" },
              { factor: "execution", metric: "deal_tcv", unit: "USD billion", basis: "not_applicable" },
              { factor: "balance_sheet", metric: "free_cash_flow", unit: "USD million", basis: "consolidated_ifrs" },
            ];
            const required = Array.isArray(req.body?.required_metric_definitions) ? req.body.required_metric_definitions : [];
            const directRows = definitions.filter(definition => !required.length || required.some((item: any) =>
              item.factor === definition.factor && item.metric === definition.metric && item.unit === definition.unit
              && item.consolidation_basis === definition.basis && item.comparison_basis === "same_quarter_prior_year"))
              .map(definition => ({ symbol: ticker, factor: definition.factor, metric_name: definition.metric,
                previous_period: quarterLabel(priorYearEnd), current_period: quarterLabel(targetPeriodEnd),
                previous_period_end_date: priorYearEnd, current_period_end_date: targetPeriodEnd,
                previous_value: previousHighlights[definition.metric], current_value: currentHighlights[definition.metric],
                unit: definition.unit, comparison_basis: "same_quarter_prior_year", consolidation_basis: definition.basis,
                quoted_label: `Page 1: For the quarter ended / quarterly Large Deal TCV; ${definition.metric}; reported IFRS, not adjusted or annual`,
                source_type: "company_filing", cutoff_date: cutoff, confidence: 1,
                extraction_method: "deterministic_infosys_quarter_highlights", extractor_version: "1.0.0",
                producer_id: "infosys-official-quarter-parser",
                ...currentDocument, previous_document: previousDocument }));
            if (directRows.length === 4) return res.json({ ticker, cutoff, method: "deterministic_infosys_quarter_highlights_v1",
              rows: directRows, diagnostics: [{ outcome: "four_factor_official_quarter_pair", target_period_end: targetPeriodEnd }] });
          }
        }
      }
      const ai = getGenAI();
      // A missing legacy observation is expected for newly requested companies.
      // Continue into official-document discovery instead of treating the old
      // 58-company evidence service as an eligibility gate.
      const anchorServiceDiagnostic = !anchorResponse.ok
        ? { outcome: "no_stored_comparison_anchor", httpStatus: anchorResponse.status }
        : null;
      const knownCompanyDomains = knownOfficialSources
        .filter((source: any) => String(source?.source_type || "").toLowerCase() === "company_filing")
        .flatMap((source: any) => {
          try { return [new URL(String(source.url)).hostname.toLowerCase().replace(/^www\./, "")]; }
          catch { return []; }
        });
      let trustedOfficialDomains = [...new Set([...officialDomains, ...knownCompanyDomains, ...(dossierCompanyProfile(ticker)?.officialDomains || [])])];
      let issuerMetadataDiagnostics:any[]=[];
      // Guidance grade reads the company's site-quirks profile first (owner, 18 Nov 2026):
      // its hand-checked or learned domains replace guesses, and its pages and patterns are tried first.
      const siteProfile=fcsGuidanceGradeEnabled()?siteProfileFor(ticker):null;
      if(siteProfile&&profileTrustedDomains(siteProfile).length){
        trustedOfficialDomains=profileTrustedDomains(siteProfile);
        issuerMetadataDiagnostics.push({outcome:'site_profile_used',domains:trustedOfficialDomains,results_pages:(siteProfile.results_pages||[]).length,url_templates:(siteProfile.url_templates||[]).length,known_documents:(siteProfile.known_documents||[]).length,link_hiding:siteProfile.link_hiding||'unknown'});
      }
      if(!trustedOfficialDomains.length) {
        const cachedIdentity=await cachedIssuerIdentity(ticker,companyName);
        if(cachedIdentity.domains.length) {
          trustedOfficialDomains=cachedIdentity.domains;
          issuerMetadataDiagnostics.push({outcome:'cached_original_issuer_identity',identity_sources:cachedIdentity.proofs});
        }
      }
      if(!trustedOfficialDomains.length && fcsGuidanceGradeEnabled()) {
        // Guidance grade never reads NSE/BSE, so find the company's own site by search:
        // the domain must carry the symbol or the company's leading name words.
        const finder=getFirecrawl();
        try {
          const found=finder?await finder.search(`${companyName} official website investor relations`,{limit:8,sources:['web'],timeout:30000} as any):null;
          const web:any[]=Array.isArray((found as any)?.web)?(found as any).web:Array.isArray((found as any)?.data?.web)?(found as any).data.web:[];
          trustedOfficialDomains=pickCompanyDomains(companyName,ticker,web.map(row=>String(row?.url||'')));
          issuerMetadataDiagnostics.push({outcome:'company_website_domain_search',result_count:web.length,domains:trustedOfficialDomains});
        } catch { issuerMetadataDiagnostics.push({outcome:'company_website_domain_search_failed'}); }
      } else if(!trustedOfficialDomains.length) {
        const metadata=await discoverFcsIssuerDomains({ticker,companyName,fetchImpl:officialDocumentFetch,search:async(instruction)=>{
          const result=await ai.models.generateContent({model,contents:instruction+' Include the literal official PDF URL in the response body, not just a citation. Do not invent a URL.',config:{tools:[{googleSearch:{}}],maxOutputTokens:2048}});
          const cited=((result as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks||[]).flatMap((chunk:any)=>chunk.web?.uri?[{uri:String(chunk.web.uri),title:String(chunk.web.title||'')}]:[]);
          return [...metadataSourceCandidates(result.text||''),...cited];
        }});
        trustedOfficialDomains=metadata.domains;issuerMetadataDiagnostics=metadata.diagnostics;
      }
      const tapetideDiscovery = await discoverTapetideFcsSources({ symbol: ticker, issuerDomains: trustedOfficialDomains, cutoff });
      issuerMetadataDiagnostics.push(...tapetideDiscovery.diagnostics);
      knownOfficialSources = [...knownOfficialSources, ...tapetideDiscovery.sources.map((source) => ({
        title: source.title,
        url: source.uri,
        published_at: source.publishedAt,
        source_type: "tapetide_discovered_official_filing",
      }))].filter((source: any, index: number, all: any[]) => all.findIndex(item => item.url === source.url) === index);
      // Guidance-grade route (owner, 18 Nov 2026): company websites only, broad acceptance.
      const guidanceGrade=fcsGuidanceGradeEnabled();
      if(guidanceGrade){
        trustedOfficialDomains=trustedOfficialDomains.filter(domain=>!/(^|\.)(nseindia|bseindia)\.(com|in)$/i.test(domain)
          || (nsePresentationsAllowed() && /^nsearchives\.nseindia\.(com|in)$/i.test(domain)));
        knownOfficialSources=knownOfficialSources.filter((source:any)=>!isExchangeHostUrl(source.url));
      }
      const discoveryClient=getFirecrawl();
      const firecrawlDiscovery=discoveryClient?await discoverFirecrawlFcsSources({ticker,companyName,cutoff,targetPeriodEnd,trustedIssuerDomains:trustedOfficialDomains,companyOnly:guidanceGrade,search:(query,options)=>discoveryClient.search(query,options)}):{candidates:[],diagnostics:[]};
      issuerMetadataDiagnostics.push(...firecrawlDiscovery.diagnostics);
      let structuredExchangeHints: Array<{uri:string;title?:string}>=[];
      if (!guidanceGrade && !firecrawlDiscovery.candidates.some(source=>/^https:\/\/nsearchives\.nseindia\.com\/corporate\/ixbrl\/[^?#]+\.html(?:[?#]|$)/i.test(source.uri))) {
        try {
          const filingYear=Number((targetPeriodEnd||cutoff).slice(0,4));
          const structuredSearch=await ai.models.generateContent({model,contents:
            `Find the direct official NSE Integrated Filing IndAS iXBRL HTML URLs for ${companyName} (NSE symbol ${ticker}), for a published quarter ending in ${filingYear} and its comparable quarter ending in ${filingYear-1}. ${targetPeriodEnd?`The current quarter ends ${targetPeriodEnd}.`:''} Only return literal https://nsearchives.nseindia.com/corporate/ixbrl/*.html links from results published by ${cutoff}. URLs are discovery hints, not financial evidence. Do not invent links or quote financial values.`,
            config:{tools:[{googleSearch:{}}],maxOutputTokens:1024}});
          const cited=((structuredSearch as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks||[])
            .flatMap((chunk:any)=>chunk.web?.uri?[{uri:String(chunk.web.uri),title:String(chunk.web.title||'NSE structured filing citation')}]:[]);
          structuredExchangeHints=[...metadataSourceCandidates(structuredSearch.text||''),...cited]
            .filter((source,index,all)=>all.findIndex(item=>item.uri===source.uri)===index).slice(0,12);
          issuerMetadataDiagnostics.push({outcome:'structured_exchange_url_discovery',candidate_count:structuredExchangeHints.length});
        } catch {
          issuerMetadataDiagnostics.push({outcome:'structured_exchange_url_discovery_unavailable'});
        }
      }
      // Guidance grade always scans the company's own investor pages: the newest results
      // are often on the site before search engines index them.
      // Result lists filled in by JavaScript are rendered with Firecrawl (guidance grade only);
      // the rendered page must stay on the company's own host.
      const renderIssuerPage=guidanceGrade&&discoveryClient?async(url:string):Promise<string|null>=>{
        const doc:any=await discoveryClient.scrape(url,{formats:['rawHtml'],onlyMainContent:false,waitFor:3000,timeout:30000} as any);
        let finalHost='';try{finalHost=new URL(String(doc?.metadata?.url||doc?.metadata?.sourceURL||url)).hostname.toLowerCase();}catch{return null;}
        if(!trustedOfficialDomains.some(root=>finalHost===root||finalHost.endsWith('.'+root)))return null;
        return typeof doc?.rawHtml==='string'?doc.rawHtml.slice(0,6_000_000):null;
      }:undefined;
      const issuerIndexDiscovery=trustedOfficialDomains.length&&(guidanceGrade||firecrawlDiscovery.candidates.length<2)?await discoverIssuerIndexLinks(trustedOfficialDomains,officialDocumentFetch,guidanceGrade?{seedPages:profileSeedPages(siteProfile),render:renderIssuerPage,renderSeeds:Boolean(siteProfile?.render_pages),maxRenders:3}:{}):{candidates:[],diagnostics:[]};
      issuerMetadataDiagnostics.push(...issuerIndexDiscovery.diagnostics);
      const officialScope = [...(guidanceGrade ? [] : ["nseindia.com", "nsearchives.nseindia.com", "bseindia.com"]), ...trustedOfficialDomains]
        .map(domain => `site:${domain}`).join(" OR ");
      const sourceScopeGuidance = guidanceGrade
        ? `Use only the company's own investor-relations website (${officialScope || "find the company's official domain"}): results PDFs, press releases and investor presentations. Never use NSE, BSE, aggregators, news sites or broker reports.`
        : trustedOfficialDomains.length
        ? `Use only official company documents or NSE/BSE filings (${officialScope}).`
        : `Use only the company's own investor-relations website or NSE/BSE filings. Find the company's official investor-relations domain when necessary; never use an aggregator, news site, broker report or search-result page.`;
      const researchMode = anchors.length ? "anchor_or_factor_discovery" : "factor_discovery";
      const requiredDefinitions = Array.isArray(req.body?.required_metric_definitions)
        ? req.body.required_metric_definitions.slice(0, 24) : [];
      const metricDefinitions = Object.entries(fundamentalMetricRegistry.metrics)
        .filter(([, definition]) => requestedFactors.includes(definition.factor_id))
        .map(([metric, definition]) => ({ metric, factor: definition.factor_id, units: [...definition.allowed_units,
          ...(definition.allowed_units.includes('INR crore') || definition.allowed_units.includes('Rs.Cr') ? ['INR lakh'] : [])] }));
      const definitionInstruction = requiredDefinitions.length
        ? `History must use these exact current-score metric definitions, units, accounting bases and comparison bases: ${JSON.stringify(requiredDefinitions)}. Omit unsupported definitions; never replace them with a different metric. Where definitions have source_label (named business segments), report those segment rows and every other named segment row in the same table, each with quotedLabel set to the printed segment name. ` : "";
      const registryInstruction = `Use only these registered canonical metric IDs and explicit units (no invented metric names or unit conversions): ${JSON.stringify(metricDefinitions)}. `;
      const researchInstruction = anchors.length
        ? `First locate the requested quarter's official documents (or the latest completed published quarter on/before cutoff when no historical quarter is requested). Check the KNOWN OFFICIAL SOURCES first. ANCHORS are older comparison hints, not permission to replace newer published results with stale data. Use an anchor only if it matches the chosen current quarter exactly; preserve its values exactly. Otherwise discover a sector-appropriate like-for-like comparison for that quarter. Both values and periods must be explicit in dated official sources.`
        : `No stored comparison anchors are available. Discover one strong, sector-appropriate, like-for-like comparison for each of these missing factors: ${requestedFactors.join(", ")}. Values may come from two dated official documents with identical metric definitions and units. Supply previousSourceUrl and previousSourceDate for the previous value, sourceUrl and sourceDate for the current value. Prefer the same quarter year-on-year. Do not manufacture values or use annual/YTD totals for a quarterly flow.`;
      const grounded = indexedTexts.some(item => item.text.trim()) ? { text: `DIRECT OFFICIAL DOCUMENTS: ${JSON.stringify(indexedTexts.map(item=>({...item,text:item.text.length>40_000?item.text.slice(0,12_000)+"\n[Middle narrative omitted; financial appendices follow]\n"+item.text.slice(-28_000):item.text})))}` } : await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text:
          `Research ${companyName} (${ticker}), sector ${sector}, using only material published on or before ${cutoff}. `
          + (targetPeriodEnd ? `HISTORICAL CHECKPOINT: use only the three-month quarter ending ${targetPeriodEnd} as the current period for ALL factors. Use explicit comparable reported prior values. Balance-sheet figures must be as of that date. Do not substitute annual, year-to-date or latest-quarter values. ` : "")
          + `${sourceScopeGuidance} ${researchInstruction} ${definitionInstruction} ${registryInstruction}`
          + `EARNINGS includes revenue, profit, PAT, EPS, EBITDA and operating profit. ECONOMICS includes margins, spreads, realizations, pricing, yields and unit economics. `
          + `EXECUTION means operating conversion such as volumes, capacity utilisation, orders converted or executed, project delivery, launches, market share, client additions, deal wins or sector-equivalent operating milestones. Sector examples include IT deal TCV and attrition; industrial order inflow/order book; vehicle production, domestic and export volumes; pharmaceutical specialty-product sales; and lender customer-franchise growth or new loans booked. `
          + `BALANCE SHEET means debt/net cash, working capital, cash flow, receivables, inventory, coverage, liquidity, capital adequacy or asset quality. `
          + `Do not use revenue, profit, EBITDA or margin as Execution. Do not estimate or turn qualitative language into numbers. `
          + `For every supported anchor state its metric, factor, exact previous period/value, exact current period/value, unit, exact publication date and direct official source URL. Include the literal official document URL in the response body as well as citations; never invent a URL. If unavailable, omit it.\n\n`
          + `REQUESTED FACTORS: ${JSON.stringify(requestedFactors)}\n\nKNOWN OFFICIAL SOURCES: ${JSON.stringify(knownOfficialSources)}\n\nANCHORS: ${JSON.stringify(anchors)}`
          + `\n\nPROVIDER CANDIDATE HINTS: ${JSON.stringify(providerFinancialCandidates)}. These hints may help locate a table, but are not evidence. Never copy a hinted value unless the same period, value, unit and accounting basis are visible in the supplied original issuer/exchange document.`
        }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 },
      });
      const searchedSources = ((grounded as any)?.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
        .map((chunk: any) => ({
          title: String(chunk?.web?.title || "").trim(),
          url: String(chunk?.web?.uri || "").trim(),
        }))
        .filter((source: any) => source.title && /^https?:\/\//i.test(source.url));
      // Identity words may help associate citations, but never establish issuer
      // domain ownership. Trust is supplied by issuer metadata/exchange filings.
      const identityTokens = [...new Set(`${ticker} ${companyName}`.toLowerCase()
        .replace(/\b(limited|ltd|company|india|industries|corporation|plc)\b/g, " ")
        .split(/[^a-z0-9]+/).filter(token => token.length >= 4))];
      // Citation titles do not establish ownership of an issuer domain.
      const directSourceHints=metadataSourceCandidates(grounded.text||'',trustedOfficialDomains).map(source=>({title:source.title||'Official document hint—requires verification',url:source.uri,published_at:null}));
      const groundedSources = [...knownOfficialSources.map((source: any) => ({
        title: `Known official ${source.source_type || "filing"}`,
        url: String(source.url),
        published_at: source.published_at || null,
      })), ...structuredExchangeHints.map(source=>({url:source.uri,title:source.title||'NSE structured filing URL hint',published_at:null})), ...firecrawlDiscovery.candidates.map(source=>({url:source.uri,title:source.title,published_at:null})), ...issuerIndexDiscovery.candidates.map(source=>({url:source.uri,title:source.title||'Issuer results index link',published_at:null})), ...directSourceHints,...searchedSources].filter((source: any, index: number, all: any[]) =>
        all.findIndex(item => item.url === source.url) === index && !(guidanceGrade && isExchangeHostUrl(source.url)));
      // Structured exchange filings avoid the damaged OCR layers found in some
      // PDFs, so they lead within each group. Only six documents are read, so documents from the requested period's
      // results window must come first (e.g. March results for a March balance sheet).
      // Guidance grade: company documents for the target quarter first (fiscal label, month, year).
      if (guidanceGrade) {
        const profileQuarter=targetPeriodEnd || latestResultsQuarterEnd(cutoff);
        const ranked=rankCompanyCandidates(groundedSources.map((s:any)=>({...s,uri:s.url})), profileQuarter);
        // Site-profile patterns and documents used before for this quarter go first; unmatched
        // template guesses that 404 cost one request each and are recorded as broken by the runner.
        const fromProfile=profileCandidateUrls(siteProfile,profileQuarter).map(source=>({url:source.uri,uri:source.uri,title:source.title,published_at:null}));
        if(fromProfile.length)issuerMetadataDiagnostics.push({outcome:'site_profile_candidates',count:fromProfile.length});
        const skip=profileExcludes(siteProfile);
        groundedSources.splice(0, groundedSources.length, ...[...fromProfile,...ranked].filter((source:any,index:number,all:any[])=>all.findIndex(item=>item.url===source.url)===index&&!skip(String(source.url))&&nseFilingBelongsTo(ticker,String(source.url),siteProfile)));
      }
      else groundedSources.splice(0, groundedSources.length, ...rankSourcesForTargetPeriod(groundedSources, targetPeriodEnd, cutoff));
      // Grounding often finds a filing but does not read its tables. Fetch a
      // bounded set of direct official PDFs before asking for structured values.
      // Guidance grade: up to 8 Firecrawl fetches for sites whose direct downloads fail (RITES' broken TLS chain, 19 Nov 2026).
      const providerTransport=discoveryClient?createFirecrawlDocumentFetch({directFetch:officialDocumentFetch,trustedIssuerDomains:trustedOfficialDomains,maxCalls:guidanceGrade?8:4,scrape:(url,options)=>discoveryClient.scrape(url,options)}):null;
      // One bounded OCR budget per review, for scanned results filings only.
      const scannedDocumentOcr = createFundamentalReviewOcr();
      const retrieval = await retrieveGroundedFcsDocuments(groundedSources.map((s:any)=>({uri:s.url,title:s.title})),{
        // Results filings with the balance sheet often run 15-16 MB (e.g. Solar's
        // Q4 FY26 filings); text extraction stays capped at 40 pages.
        trustedIssuerDomains:trustedOfficialDomains,// Guidance grade: 10 documents for an earlier quarter (a June/December quarter also needs the
        // half-year results that print the balance sheet; ITC, 19 Nov 2026).
        maxDocuments:guidanceGrade?(String(req.body?.target_period_end||"").trim()?10:8):6,maxRequests:guidanceGrade?(String(req.body?.target_period_end||"").trim()?40:32):24,timeoutMs:45_000,maximumPages:40,
        maxDocumentBytes:20*1024*1024,maxTotalBytes:64*1024*1024,fetchImpl:providerTransport?.fetchImpl||officialDocumentFetch,
        ...(guidanceGrade?{orderLandingLinks:(links:any[])=>rankCompanyCandidates(links.filter((link:any)=>!isNonResultsDocument(link.uri,link.title||'')),targetPeriodEnd||latestResultsQuarterEnd(cutoff))}:{}),
        ...(scannedDocumentOcr?{ocr:scannedDocumentOcr.ocr}:{}),
      });
      issuerMetadataDiagnostics.push(...(providerTransport?.diagnostics||[]));
      const issuerHints=[...new Set(retrieval.documents.flatMap(doc=>exchangeIssuerDomainHints({documentUrl:doc.sourceUrl,documentText:doc.text,companyName,ticker})))];
      if(issuerHints.some(domain=>!trustedOfficialDomains.includes(domain))) {
        trustedOfficialDomains=[...new Set([...trustedOfficialDomains,...issuerHints])];
        const remaining=groundedSources.filter((s:any)=>!retrieval.documents.some(d=>d.discoveryUrl===s.url||d.sourceUrl===s.url));
        const additional=await retrieveGroundedFcsDocuments(remaining.map((s:any)=>({uri:s.url,title:s.title})),{trustedIssuerDomains:trustedOfficialDomains,maxDocuments:3,maxRequests:12,timeoutMs:25_000,maximumPages:40,maxDocumentBytes:20*1024*1024,maxTotalBytes:64*1024*1024,fetchImpl:officialDocumentFetch,
          ...(scannedDocumentOcr?{ocr:scannedDocumentOcr.ocr}:{})});
        for(const doc of additional.documents)if(retrieval.documents.length<6&&!retrieval.documents.some(d=>d.sha256===doc.sha256))retrieval.documents.push(doc);
        retrieval.diagnostics.push(...additional.diagnostics);
      }
      // A short symbol also finds other issuers' NSE filings (ITC finds ITCHOTELS, SIEMENS
      // finds Siemens Energy). Drop them, then refill the freed slots from the next
      // candidates (at most twice) so the year-on-year pair is not crowded out.
      const attempted=new Set<string>();
      const dropOtherIssuers=()=>{
        for (let index=retrieval.documents.length-1;index>=0;index--) {
          const document=retrieval.documents[index];
          if (guidanceGrade && isExchangeHostUrl(document.sourceUrl)) {
            retrieval.diagnostics.push({stage:'extraction',code:'exchange_host_excluded',url:document.sourceUrl});
            retrieval.documents.splice(index,1);
          } else if (guidanceGrade && !nseFilingBelongsTo(ticker,document.sourceUrl,siteProfile)) {
            retrieval.diagnostics.push({stage:'extraction',code:'nse_filing_of_another_company',url:document.sourceUrl});
            retrieval.documents.splice(index,1);
          } else if (!nseStructuredFilingMatchesSymbol(document.sourceUrl,document.text,ticker)) {
            retrieval.diagnostics.push({stage:'extraction',code:'structured_filing_issuer_mismatch',url:document.sourceUrl});
            retrieval.documents.splice(index,1);
          }
        }
      };
      for(const d of retrieval.diagnostics)if(d.url)attempted.add(d.url);
      for(const d of retrieval.documents){attempted.add(d.sourceUrl);if(d.discoveryUrl)attempted.add(d.discoveryUrl);}
      dropOtherIssuers();
      for(let pass=0;pass<2&&retrieval.documents.length<6;pass++){
        const remaining=groundedSources.filter((s:any)=>!attempted.has(s.url)).slice(0,12);
        if(!remaining.length)break;
        const refill=await retrieveGroundedFcsDocuments(remaining.map((s:any)=>({uri:s.url,title:s.title})),{trustedIssuerDomains:trustedOfficialDomains,
          maxDocuments:6-retrieval.documents.length,maxRequests:12,timeoutMs:25_000,maximumPages:40,maxDocumentBytes:20*1024*1024,maxTotalBytes:64*1024*1024,
          fetchImpl:providerTransport?.fetchImpl||officialDocumentFetch,...(scannedDocumentOcr?{ocr:scannedDocumentOcr.ocr}:{})});
        for(const s of remaining)attempted.add(s.url);
        for(const d of refill.diagnostics)if(d.url)attempted.add(d.url);
        for(const doc of refill.documents){attempted.add(doc.sourceUrl);if(!retrieval.documents.some(d=>d.sha256===doc.sha256))retrieval.documents.push(doc);}
        retrieval.diagnostics.push(...refill.diagnostics,{stage:'extraction',code:'structured_filing_refill',url:'',detail:String(refill.documents.length)});
        dropOtherIssuers();
      }
      // Guidance grade: if the company's site lacks the latest quarter's results, use the
      // quarter before it for every factor (never a mix of quarters).
      if (guidanceGrade && targetPeriodEnd && !String(req.body?.target_period_end || "").trim()) {
        const named = (quarter: string) => retrieval.documents.some(doc => {
          let url = doc.sourceUrl; try { url = decodeURIComponent(url); } catch { /* keep */ }
          return quarterMentioned(`${url}\n${doc.text.slice(0, 6000)}`, quarter);
        });
        const earlier = previousQuarterEnd(targetPeriodEnd);
        if (!named(targetPeriodEnd) && named(earlier)) {
          issuerMetadataDiagnostics.push({ outcome: "guidance_quarter_fallback", from: targetPeriodEnd, to: earlier });
          targetPeriodEnd = earlier;
        }
      }
      if (scannedDocumentOcr) issuerMetadataDiagnostics.push(...scannedDocumentOcr.diagnostics);
      // OCR text belongs to the exact bytes that were read; if a re-download
      // differs, fall back to the file's own text layer instead.
      const retrievedDocumentText=(url:string,sha256:string)=>{
        const document=retrieval.documents.find(doc=>doc.sourceUrl===url);
        return document && (!document.textSource || document.sha256===sha256) ? document : undefined;
      };
      // NSE structured filings state their period and basis deep inside; lead with them so the
      // extractor can pair a quarter with the same quarter a year earlier on the same basis.
      // Only the model's context gets this line; verification reads the original text.
      const discoveredTexts=retrieval.documents.map(doc=>{
        const label=nseStructuredFilingContextLine(doc.sourceUrl,doc.text);
        return {sourceUrl:doc.sourceUrl,
          sourceDate:knownOfficialSources.find((s:any)=>s.url===doc.sourceUrl)?.published_at || null,
          text:label?`${label}\n${doc.text}`:doc.text};
      });
      const resolveEvidenceUrl=(url:string)=>{
        const matches=retrieval.documents.filter(doc=>doc.discoveryUrl===url||doc.sourceUrl===url);
        return matches.length===1?matches[0].sourceUrl:url;
      };
      for(const doc of retrieval.documents)if(!groundedSources.some((s:any)=>s.url===doc.sourceUrl))groundedSources.push({url:doc.sourceUrl,title:doc.title||'Retrieved official document'});
      const fetchEvidenceDocument:typeof fetch=async(input,init)=>{
        const url=String(input),cached=retrieval.documents.find(doc=>doc.sourceUrl===url);
        if(!cached)return officialDocumentFetch(input,init);
        const response=new Response(new Uint8Array(cached.bytes),{headers:{'content-type':cached.mediaType}});
        Object.defineProperty(response,'url',{value:cached.sourceUrl});return response;
      };
      const factorEvidenceSchema = {
        type: "OBJECT", required: ["rows"], properties: {
          rows: { type: "ARRAY", items: { type: "OBJECT", required: ["factor", "metricName", "unit", "previousUnit", "previousPeriod", "currentPeriod", "previousPeriodEndDate", "currentPeriodEndDate", "comparisonBasis", "consolidationBasis", "previousValue", "currentValue", "sourceUrl", "sourceDate", "quotedLabel"], properties: {
            factor: { type: "STRING" }, metricName: { type: "STRING", enum: metricDefinitions.map(definition => definition.metric) }, previousPeriod: { type: "STRING" }, currentPeriod: { type: "STRING" },
            previousPeriodEndDate: { type: "STRING" }, currentPeriodEndDate: { type: "STRING" },
            comparisonBasis: { type: "STRING", enum: ["same_quarter_prior_year", "year_to_date_prior_year", "sequential_quarter", "annual_prior_year", "point_in_time_prior_period"] },
            consolidationBasis: { type: "STRING", enum: [...ACCOUNTING_BASES] },
            previousValue: { type: "NUMBER" }, currentValue: { type: "NUMBER" }, unit: { type: "STRING" }, previousUnit: { type: "STRING" }, sourceUrl: { type: "STRING" }, sourceDate: { type: "STRING" },
            previousSourceUrl: { type: "STRING" }, previousSourceDate: { type: "STRING" },
            quotedLabel: { type: "STRING" },
          } } },
        },
      };
      // An unscored issuer with no readable original has no admissible extraction
      // input. Do not spend another model call turning search prose into candidates.
      if (!retrieval.documents.length && !indexedTexts.some(item => item.text.trim()) && !knownOfficialSources.length) {
        return res.json({ ticker, cutoff, rows: [], diagnostics: [
          ...issuerMetadataDiagnostics.map(d => d.outcome ? d : {outcome:d.code,stage:'issuer_metadata_'+d.stage,sourceUrl:d.url,detail:d.detail}),
          ...retrieval.diagnostics.map(d => ({outcome:d.code,stage:d.stage,sourceUrl:d.url,detail:d.detail})),
          {outcome:'official_document_retrieval_summary',source_reference_count:groundedSources.length,retrieved_document_count:0,text_character_count:0},
          {outcome:'structured_extraction_skipped_no_readable_official_document'},
          ...(anchorServiceDiagnostic ? [anchorServiceDiagnostic] : []),
        ] });
      }
      const extractionRequest = {
        model,
        contents: [{ role: "user", parts: [{ text:
          `Extract comparisons directly from the supplied original document text into JSON for ALL requested factors (${requestedFactors.join(", ")}). Search prose and stored anchors are discovery context only, not numeric evidence. Every row must have a direct official-company, NSE or BSE URL and an exact publication date. `
          + (targetPeriodEnd ? `Every currentPeriodEndDate must equal ${targetPeriodEnd}; flow metrics must cover that quarter only, not annual or cumulative totals. ` : "")
          + (!targetPeriodEnd ? `Choose the latest explicitly reported completed quarter supported by the documents, on or before the cutoff, and use that SAME currentPeriodEndDate for every factor. Do not combine different quarters or annual/YTD flow totals. Older stored anchors are context, not permission to replace the latest quarter with stale data. ` : "")
          + `Prefer official structured exchange HTML tables to PDF text when both cover the requested metric and periods. PDF text can contain OCR-corrupted digits; never repair ambiguous digits by guessing. Current-quarter and year-to-date columns are not two comparison periods. Use a separate prior-period filing when needed. NSE structured results filings print one quarter each and begin with a bracketed line giving that quarter and its basis: take the current value from the current quarter's filing and the previous value from the filing for the same quarter a year earlier on the same basis (Consolidated with Consolidated, Standalone with Standalone), with previousSourceUrl set to that earlier filing. `
          + `For sourceUrl, copy the exact url paired with the cited title in the supplied source index; never put a title in sourceUrl. `
          + `Use at most two candidate comparisons per requested factor (Execution segment rows: up to six) so a rejected candidate does not suppress a valid alternative. Previous and current values may come from separate supplied official documents: provide previousSourceUrl/previousSourceDate as well as sourceUrl/sourceDate. Use the supplied publication date when present; otherwise extract an explicit release/filing date from that document's header. Never use a reporting-period end or download date as a publication date. Never invent or convert values or units. `
          + `Give the exact previousPeriodEndDate and currentPeriodEndDate as YYYY-MM-DD. Set comparisonBasis to exactly one of same_quarter_prior_year, year_to_date_prior_year, sequential_quarter, annual_prior_year, or point_in_time_prior_period. Use one of these registered consolidation bases: ${JSON.stringify([...ACCOUNTING_BASES])}; choose only a basis explicitly supported by the document, and obey required metric definitions for history. quotedLabel must briefly identify the table or exact reported comparison. `
          + `Copy each number and unit EXACTLY as printed in its OWN filing. unit is the current document's denomination; previousUnit is the previous document's denomination. If the earlier filing says INR (in Actuals) and the newer filing says INR Lakhs, use those different units and copy each unscaled printed number (for example, 21544500000 and 366820), even though their magnitudes differ. Never divide or multiply source values yourself. INR mn means INR million, not INR crore. Parentheses indicate negative amounts. EBITDAR is not EBITDA; omit an unsupported metric rather than rename it. For Economics use a separately reported registered margin when available. For Execution use a registered operating measure. When the issuer prints an order book, return order_book: the order book as at currentPeriodEndDate versus the order book as at the previous quarter end (point_in_time_prior_period), each from the filing that states it (previousSourceUrl may be the earlier filing). Otherwise return each named business segment row as segment_revenue (up to six rows, quotedLabel = that segment's printed name); never use a Total, consolidated or company-wide revenue row as segment_revenue. For Balance Sheet look for comparable debt/liquidity tables; balances and ratios as at a date (debt, net debt, equity, current ratio) use comparisonBasis point_in_time_prior_period, never annual_prior_year. total_debt must be the issuer's own printed "Total Debt" line (quotedLabel containing "Total Debt"); never add up borrowings lines yourself. Prefer consolidated statements over standalone when both exist. Never infer missing values. Return an empty rows array when evidence is inadequate.\n\n`
          + (guidanceGrade && targetPeriodEnd && latestHalfYearEnd(targetPeriodEnd) !== targetPeriodEnd ? `Exception: Balance Sheet items come from the latest half-year balance sheet, as at ${latestHalfYearEnd(targetPeriodEnd)}, compared with the balance sheet a year or half-year earlier. ` : "")
          + (guidanceGrade ? `COLUMNS: results tables print the current quarter next to BOTH the preceding quarter and the same quarter last year, in an order that differs by company (e.g. Sep 2026 | Jun 2026 | Sep 2025, or Sep 2026 | Sep 2025 | Jun 2026). Read the column-header dates and take previousValue from the column dated the same quarter one year earlier, never from the preceding quarter. LAYOUT: PDF text often prints a table's row labels first and then its numbers as a separate block in the same row order, one line per row with the current column first (e.g. labels 'Equity share capital, Other equity, Total equity' followed later by the lines 'a1 b1', 'a2 b2', 'a3 b3', where a3 is current Total equity and b3 its comparison); match numbers to labels by their order, and use the statement's column headings for the dates. ` : "")
          + (guidanceGrade ? `COMPANY FILINGS: a company's results PDF or press release prints the quarter together with the same quarter a year earlier (and the previous year-end beside the half-year balance sheet). Take BOTH values from that one table: set previousSourceUrl to the same URL as sourceUrl and comparisonBasis to same_quarter_prior_year (point_in_time_prior_period for balance-sheet items). If the document gives no publication date, leave sourceDate as an empty string rather than guessing. For Balance Sheet, prefer net_worth (the printed Total equity line) or the printed debt_to_equity ratio; a printed total borrowings line may be reported as total_debt (this replaces the Total Debt rule above). Never add lines up yourself. For Earnings return revenue (Revenue from operations) and pat (Profit after tax / Profit for the period) as the two rows; use net_total_income only when no revenue line is printed. For Execution prefer order book, volumes or named segment revenue from the investor presentation, press release or segment table. Volumes (sales_volume, production_volume) may use the unit exactly as printed (for example units, vehicles, MMT, million cases, KL, tonnes) even if it is not in the unit list, as long as both periods use the same unit. If the document gives only a growth rate, use volume_growth in percent. ` : "")
          // Owner, 15 Dec 2026: single-segment companies may use a narrower revenue split or operating count as Execution.
          // Off unless FCS_WIDE_EXECUTION=true, so the released reader is unchanged until the owner approves it.
          + (guidanceGrade && process.env.FCS_WIDE_EXECUTION === "true" ? `SINGLE-SEGMENT COMPANIES: many companies report one business segment and print no segment table. For them, look in the presentation or press release, in this order, for (1) order book, volumes, capacity utilisation, store, branch, hotel-room, hospital-bed or customer counts; (2) revenue split by product line, brand or category; (3) revenue split by region (for example domestic and exports); (4) revenue split by sales channel or end-use industry. Return each named line of ONE split as segment_revenue, with quotedLabel = that line's printed name. Use printed amounts only, never a percentage share. STILL NOT EXECUTION, omit them: company-wide revenue or income, a single segment that equals the whole company, revenue from the top customers, EBITDA or profit tables, half-year or full-year amounts, and targets or installed capacity. Both values must be PRINTED for the same quarter in the two years (a balance such as an order book or store count may be compared with an earlier date); never reuse one figure for both periods, never take a growth percentage as an amount, and check that the label, not a neighbouring chart, belongs to the figure. ` : "")
          + (guidanceGrade ? executionHintText(siteProfile) : "")
          + definitionInstruction
          + registryInstruction
          + `\nPROVIDER CANDIDATE HINTS (navigation only, never evidence): ${JSON.stringify(providerFinancialCandidates)}. A hinted number may be returned only if the same value, period, unit and accounting basis are explicitly visible in the original document text below. Otherwise omit it.\n`
          + `\nDIRECTLY RETRIEVED OFFICIAL DOCUMENT TEXT: __FCS_FACTOR_DOCUMENT_CONTEXT__\n`
          + `REQUESTED FACTORS: ${JSON.stringify(requestedFactors)}\n\nSOURCE INDEX: ${JSON.stringify(groundedSources)}\n\n`
          + (discoveredTexts.length ? '' : `RESEARCH CONTEXT (not verified values): ${grounded.text||''}`)
        }] }],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 8192,
          responseSchema: factorEvidenceSchema,
        },
      };
      const factorExtraction=await extractFcsFactors(requestedFactors.map(String),async (factor,attempt)=>{
        const request:any=structuredClone(extractionRequest);
        // 1 Dec 2026: when the caller names this factor's measures (required_metric_definitions), offer the model only
        // those; any other measure is rejected later as historical_metric_definition_mismatch anyway. Lets a lender read
        // ask for NPA % instead of getting net worth/borrowings (the two-row cap per factor).
        const requiredForFactor=new Set(requiredDefinitions.filter((d:any)=>d?.factor===factor).map((d:any)=>String(d.metric)));
        const narrowed=metricDefinitions.filter(d=>d.factor===factor&&requiredForFactor.has(d.metric));
        const definitions=narrowed.length?narrowed:metricDefinitions.filter(d=>d.factor===factor);
        request.contents[0].parts[0].text=request.contents[0].parts[0].text
          .replace(`ALL requested factors (${requestedFactors.join(', ')})`,`the single requested factor ${factor}`)
          .replace(registryInstruction,`Use only these metric definitions: ${JSON.stringify(definitions)}. `)
          .replace(`REQUESTED FACTORS: ${JSON.stringify(requestedFactors)}`,`REQUESTED FACTOR: ${factor}`)
          .replace('__FCS_FACTOR_DOCUMENT_CONTEXT__',JSON.stringify(selectFcsFactorContext(discoveredTexts,factor as FcsFactor)));
        Object.assign(request.config,fcsExtractionGenerationConfig(model,attempt));
        if(attempt) request.contents[0].parts[0].text+=' Return at most one complete evidence row. If evidence is insufficient, return {"rows":[]}. Do not return an incomplete object.';
        request.config.responseSchema.properties.rows.items.properties.factor.enum=[factor];
        request.config.responseSchema.properties.rows.items.properties.metricName.enum=definitions.map(d=>d.metric);
        // 15 Dec 2026 (test only, FCS_PDF_PAGES=true): also show the model the company's own PDF pages for Execution, because the
        // text layer scrambles charts. Every returned value is still checked against the original by the code below.
        if(factor==='execution'&&process.env.FCS_PDF_PAGES==='true'){
          const wanted=new Set((siteProfile?.known_documents||[]).filter(d=>d.period_end===targetPeriodEnd).map(d=>d.url.split('/').pop()));
          let budget=14_000_000;const attached:string[]=[];
          for(const doc of [...retrieval.documents].filter(d=>d.mediaType==='application/pdf'&&wanted.has(d.sourceUrl.split('/').pop()))
            .sort((a,b)=>Number(/present|ppt|investor/i.test(b.sourceUrl))-Number(/present|ppt|investor/i.test(a.sourceUrl)))){
            if(attached.length>=2||doc.byteLength>budget)continue;
            budget-=doc.byteLength;attached.push(doc.sourceUrl);
            request.contents[0].parts.push({text:`\nPDF PAGES of ${doc.sourceUrl}: read charts and tables from these pages; match each figure to its own bar, label and period. In a stacked bar, match each number to its legend COLOUR; the legend order is often not the stacking order. Use the quarter chart, not the half-year chart. Where a chart shows three quarters (for example Q2FY26, Q1FY27, Q2FY27), compare the SAME quarter of both years: the first and last bars, never the middle one.`},
              {inlineData:{mimeType:'application/pdf',data:Buffer.from(doc.bytes).toString('base64')}});
          }
          if(!attempt)issuerMetadataDiagnostics.push({outcome:'pdf_pages_attached',count:attached.length,urls:attached});
        }
        const response:any=await ai.models.generateContent(request);
        const text=String(response?.text||'').trim();
        if(!text){
          const error:any=new Error('The model returned no structured text.');
          error.code='MODEL_TEXT_EMPTY';
          error.usageMetadata=response?.usageMetadata;
          error.finishReason=String(response?.candidates?.[0]?.finishReason||'');
          error.responsePartTypes=[...new Set((response?.candidates||[]).flatMap((candidate:any)=>(candidate?.content?.parts||[])
            .flatMap((part:any)=>Object.keys(part||{}).filter(key=>key!=='text'))))];
          throw error;
        }
        return {text,finishReason:String(response?.candidates?.[0]?.finishReason||''),usageMetadata:response?.usageMetadata};
      });
      issuerMetadataDiagnostics.push(...factorExtraction.diagnostics);
      let parsed: any;
      let structuredOutput = JSON.stringify({rows:factorExtraction.rows});
      let modelJsonRepaired = false;
      try {
        parsed = JSON.parse(sanitizeJsonShell(structuredOutput));
      } catch (parseError: any) {
        // Gemini can rarely violate its response schema by omitting a comma in a
        // long array. One bounded schema-constrained repair is cheaper and more
        // reliable than failing the whole company or rerunning grounded search.
        console.warn(`[factor-evidence/${ticker}] malformed model JSON; attempting one repair:`, parseError?.message || parseError);
        const repaired = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text:
            `Repair the malformed JSON below. Preserve every supplied value exactly, do not add evidence, and discard any incomplete trailing row. `
            + `Return only valid JSON matching the required schema.\n\n${structuredOutput}`
          }] }],
          config: {
            responseMimeType: "application/json",
            maxOutputTokens: 8192,
            responseSchema: factorEvidenceSchema,
          },
        });
        structuredOutput = repaired.text || "{}";
        parsed = JSON.parse(sanitizeJsonShell(structuredOutput));
        modelJsonRepaired = true;
      }
      const rows: any[] = [];
      const diagnostics: any[] = [];
      diagnostics.push({outcome:'structured_extraction_summary',requested_factors:requestedFactors,candidate_count:Array.isArray(parsed.rows)?parsed.rows.length:0});
      diagnostics.push(...issuerMetadataDiagnostics.map(d=>d.outcome?d:{outcome:d.code,stage:'issuer_metadata_'+d.stage,sourceUrl:d.url,detail:d.detail}));
      diagnostics.push(...retrieval.diagnostics.map(d=>({outcome:d.code,stage:d.stage,sourceUrl:d.url,detail:d.detail})),
        {outcome:'official_document_retrieval_summary',source_reference_count:groundedSources.length,retrieved_document_count:retrieval.documents.length,text_character_count:retrieval.documents.reduce((n,d)=>n+d.text.length,0)});
      if (anchorServiceDiagnostic) diagnostics.push(anchorServiceDiagnostic);
      const seen = new Set<string>();
      const normalizeSourceLabel = (value: unknown) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const numericVariants = (value: number) => [...new Set([
        String(value), value.toFixed(1), value.toFixed(2), Math.round(value).toString(),
      ].map(item => item.replace(/[,\.\s]/g, "")))].filter(item => item && item !== "nan");
      const containsEvidenceValue = (text: string, value: number) => {
        return containsReportedNumber(text, value);
      };
      const matchingAnchor = (candidate: any, mapping: any) => anchors.find((anchor: any) =>
        anchor.factor === mapping?.factor
        && mapBmsFactorMetric(anchor.metric_name)?.metric === mapping?.metric
        && String(anchor.previous_period || "").trim() === String(candidate?.previousPeriod || "").trim()
        && String(anchor.current_period || "").trim() === String(candidate?.currentPeriod || "").trim()
        && Number(anchor.previous_value) === Number(candidate?.previousValue)
        && Number(anchor.current_value) === Number(candidate?.currentValue));
      const groundedSourceIdentifiesCompany = (sourceUrl: string) => searchedSources.some((source: any) =>
        source.url === sourceUrl
        && identityTokens.some(token => String(source.title || "").toLowerCase().includes(token)));
      const periodToken = (value: unknown) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
      const metricLabels = (metric: unknown) => {
        const canonical = mapBmsFactorMetric(metric)?.metric || String(metric || "").trim().toLowerCase();
        const aliases: Record<string, string[]> = {
          pat: ["pat", "profit after tax", "profit for the period", "profit attributable", "net profit"],
          net_profit: ["net profit", "profit for the period", "profit attributable", "profit after tax"],
          revenue: ["revenue", "operating revenue", "revenue from operations", "net sales"],
          eps: ["eps", "earnings per share"],
          // Some issuer presentations print the transposed spelling EBIDTA.
          // The same source row and values must still pass verification.
          ebitda: ["ebitda", "ebidta"],
          operating_margin: ["operating margin"],
          passenger_load_factor: ["passenger load factor", "load factor"],
          financing_margin: ["financing margin"],
          nim: ["nim", "net interest margin"],
          large_deal_tcv: ["large deal tcv", "large deal wins", "large deals"],
          deal_tcv: ["large deal", "total contract value", "tcv"],
          new_deal_wins_total_contract_value_tcv: ["new deal wins", "total contract value", "tcv"],
          automotive_quarterly_volumes: ["automotive quarterly volumes", "automotive volumes", "volumes"],
          coal_offtake: ["coal offtake", "offtake"],
          aluminium_upstream_shipments_india: ["aluminium upstream shipments", "upstream shipments", "shipments"],
          voluntary_attrition_trailing_twelve_months: ["voluntary attrition", "attrition"],
          total_equity: ["total equity", "shareholders equity"],
          // Exchange Reg. 33/52 disclosures print "Debt equity ratio".
          debt_to_equity: ["debt to equity", "debt equity ratio", "debt-equity ratio"],
          free_cash_flow: ["free cash flow", "fcf"],
          consolidated_cash_and_investments: ["consolidated cash and investments", "cash and investments"],
          cash_and_cash_equivalents_consolidated: ["cash and cash equivalents", "cash equivalents"],
        };
        return aliases[canonical] || [canonical.replaceAll("_", " ")];
      };
      const documentSupportsAnchor = (documentText: string, anchor: any) => {
        // Segment and issuer-named rows (e.g. "Domestic Explosives") never print
        // the canonical metric name, so also search the quoted source label.
        const labels = [...new Set([...metricLabels(anchor.metric_name), ...sourceLabelVariants(anchor.quoted_label)])];
        const structuredTables = [...documentText.matchAll(/\[TABLE\]([\s\S]*?)\[\/TABLE\]/g)].map(match => match[1]);
        if (structuredTables.length) {
          // NSE iXBRL is already tabular evidence. Require the metric label and
          // exact source values to occur on the same preserved table row, with
          // the requested reporting period(s) present in that table. A nearby
          // value elsewhere in the flattened filing must not validate a row.
          return structuredTables.some(table => {
            if (!containsReportingPeriod(table, anchor.previous_period, anchor.previous_period_end_date)
              || !containsReportingPeriod(table, anchor.current_period, anchor.current_period_end_date)) return false;
            const lines = table.split(/\r?\n/);
            return lines.some(line => {
              const lowerLine = line.toLowerCase();
              const hasMetric = labels.some(label => {
                let index = lowerLine.indexOf(label);
                while (index >= 0) {
                  if (!/[a-z0-9]/.test(lowerLine[index - 1] || "")
                    && !/[a-z0-9]/.test(lowerLine[index + label.length] || "")) return true;
                  index = lowerLine.indexOf(label, index + label.length);
                }
                return false;
              });
              return hasMetric
                && containsEvidenceValue(line, Number(anchor.previous_value))
                && containsEvidenceValue(line, Number(anchor.current_value));
            });
          });
        }
        const lower = documentText.toLowerCase().replace(/\s+/g, " ");
        for (const label of labels) {
          let index = lower.indexOf(label);
          while (index >= 0) {
            // Prevent EBITDA matching EBITDAR and PAT matching unrelated words.
            if(/[a-z0-9]/.test(lower[index-1]||'')||/[a-z0-9]/.test(lower[index+label.length]||'')) {index=lower.indexOf(label,index+label.length);continue;}
            const window = lower.slice(Math.max(0, index - 3000), index + label.length + 3000);
            const valueWindow = lower.slice(Math.max(0, index - 350), index + label.length + 350);
            if (containsEvidenceValue(valueWindow, Number(anchor.previous_value))
              && containsEvidenceValue(valueWindow, Number(anchor.current_value))
              && containsReportingPeriod(window, anchor.previous_period, anchor.previous_period_end_date)
              && containsReportingPeriod(window, anchor.current_period, anchor.current_period_end_date)) return true;
            index = lower.indexOf(label, index + label.length);
          }
        }
        return false;
      };

      // Reuse an already verified official filing deterministically. The
      // document must contain the metric label, both reporting periods and
      // both exact stored values in the same local context.
      const knownDocumentContexts: Array<{ sourceUrl: string; sourceDate: string; documentText: string }> = [];
      for (const knownSource of knownOfficialSources) {
        // Old legacy documents cannot establish an unanchored new quarter.
        if (targetPeriodEnd && !anchors.length && !indexedSources.some(source => source.url === knownSource.url)) continue;
          const sourceUrl = resolveEvidenceUrl(String(knownSource.url || ""));
        const sourceDate = exactEvidenceDate(knownSource.published_at);
        if (!sourceDate || sourceDate > cutoff || !isOfficialDossierSource(sourceUrl, trustedOfficialDomains)) continue;
        try {
          const verification = await fetch(sourceUrl, {
            method: "GET", redirect: "follow", signal: AbortSignal.timeout(30_000),
            headers: { "user-agent": "AlphaSynth-Research/1.0" },
          });
          const verifiedUrl = verification.url || sourceUrl;
          if (!verification.ok || !isOfficialDossierSource(verifiedUrl, trustedOfficialDomains)) throw new Error(`HTTP ${verification.status}`);
          const maximumBytes = 20 * 1024 * 1024;
          const declaredBytes = Number(verification.headers.get("content-length") || 0);
          if (declaredBytes > maximumBytes) throw new Error("document_too_large");
          const contentType = String(verification.headers.get("content-type") || "").toLowerCase();
          const bytes = Buffer.from(await verification.arrayBuffer());
          if (!bytes.length || bytes.length > maximumBytes) throw new Error("invalid_document_size");
          const documentText = contentType.includes("pdf") || /\.pdf(?:[?#]|$)/i.test(verifiedUrl)
            ? await extractPdfTextLocally(bytes, 80)
            : bytes.toString("utf8").replace(/<[^>]+>/g, " ");
          if (documentText.trim()) knownDocumentContexts.push({ sourceUrl: verifiedUrl, sourceDate, documentText });
          let admittedFromSource = 0;
          for (const anchor of anchors) {
            const mapping = mapBmsFactorMetric(anchor.metric_name);
            const unit = String(anchor.unit || "").trim();
            const key = `${mapping?.factor}|${mapping?.metric}|${anchor.previous_period}|${anchor.current_period}`;
            if (!mapping || !unit || seen.has(key) || !documentSupportsAnchor(documentText, anchor)) continue;
            const hostname = new URL(verifiedUrl).hostname.toLowerCase();
            seen.add(key);
            admittedFromSource += 1;
            rows.push({
              symbol: ticker, factor: mapping.factor, metric_name: mapping.metric,
              previous_period: String(anchor.previous_period), current_period: String(anchor.current_period),
              previous_value: Number(anchor.previous_value), current_value: Number(anchor.current_value), unit,
              source_type: hostname.endsWith("nseindia.com") ? "nse_filing" : hostname.endsWith("bseindia.com") ? "bse_filing" : "company_filing",
              source_ref: verifiedUrl, source_date: sourceDate, cutoff_date: cutoff, confidence: 0.9,
            });
            diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: "admitted_known_official_document" });
          }
          if (anchors.length && !admittedFromSource) diagnostics.push({ sourceUrl: verifiedUrl, outcome: "known_official_document_no_context_match" });
        } catch (error: any) {
          diagnostics.push({ sourceUrl, outcome: "known_official_document_not_retrievable", detail: String(error?.message || error) });
        }
      }
      // Google Search grounding is useful for discovery but can return no usable
      // comparison even after an official filing was fetched successfully. In
      // that case, extract directly from a small bounded set of those documents.
      // The normal deterministic mapping and source-value verification below
      // still apply, so this fallback cannot publish unsupported model output.
      if ((!Array.isArray(parsed.rows) || parsed.rows.length === 0)
        && rows.length === 0 && knownDocumentContexts.length) {
        const documentBudget = knownDocumentContexts.slice(0, 3).map(context => ({
          sourceUrl: context.sourceUrl,
          sourceDate: context.sourceDate,
          text: context.documentText.slice(0, 30_000),
        }));
        try {
          const extracted = await ai.models.generateContent({
            model,
            contents: [{ role: "user", parts: [{ text:
              `Extract explicit, like-for-like numeric comparisons for ${companyName} (${ticker}) from the official documents below. `
              + `Return at most one strong comparison for each requested factor (${requestedFactors.join(", ")}). `
              + definitionInstruction
              + registryInstruction
              + (targetPeriodEnd ? `Use only the three-month quarter ending ${targetPeriodEnd}; do not substitute annual, cumulative or another quarter's figures. ` : "")
              + `Both raw values, both reporting periods, exact period-end dates, consolidation basis and units must appear in the supplied documents. unit is the current filing's denomination and previousUnit is the earlier filing's denomination; copy each number as printed without scaling. Separate previous and current documents are permitted with their respective exact URLs and publication dates. `
              + `Set comparisonBasis to one registered basis and consolidationBasis to a supported value from ${JSON.stringify([...ACCOUNTING_BASES])}. Include a short quotedLabel identifying the comparison. `
              + `Use the document's sourceUrl and sourceDate exactly as supplied. Do not infer, calculate, annualize, or use a metric outside the requested factors. `
              + `Return an empty rows array when the text does not provide an exact comparison.\n\nDOCUMENTS: ${JSON.stringify(documentBudget)}`
            }] }],
            config: {
              responseMimeType: "application/json",
              maxOutputTokens: 8192,
              responseSchema: factorEvidenceSchema,
            },
          });
          const directParsed: any = JSON.parse(sanitizeJsonShell(extracted.text || "{}"));
          if (Array.isArray(directParsed?.rows) && directParsed.rows.length) {
            parsed.rows = directParsed.rows;
            diagnostics.push({ outcome: "direct_official_document_extraction", candidateCount: directParsed.rows.length });
          }
        } catch (error: any) {
          diagnostics.push({ outcome: "direct_official_document_extraction_failed", detail: String(error?.message || error) });
        }
      }
      if ((!Array.isArray(parsed.rows) || parsed.rows.length === 0) && rows.length === 0) {
        diagnostics.push({
          outcome: "model_returned_no_verified_factor_comparison",
          anchorCount: anchors.length,
          knownOfficialSourceCount: knownOfficialSources.length,
          searchedSourceCount: searchedSources.length,
        });
      }
      for (const candidate of (Array.isArray(parsed.rows) ? parsed.rows : []).slice(0, 20)) {
        const mapping = mapBmsFactorMetric(candidate?.metricName);
        const rawSourceUrl = String(candidate?.sourceUrl || "").trim();
        const markdownUrl = rawSourceUrl.match(/^\[[^\]]*\]\((https?:\/\/[^)]+)\)$/i)?.[1];
        const indexedUrl = groundedSources.find((source: any) =>
          normalizeSourceLabel(source.title) === normalizeSourceLabel(rawSourceUrl))?.url;
        const sourceUrl = resolveEvidenceUrl(markdownUrl || (/^https?:\/\//i.test(rawSourceUrl) ? rawSourceUrl : indexedUrl || rawSourceUrl));
        // Company words in a hostname are not proof of official ownership.
        let sourceDate = exactEvidenceDate(candidate?.sourceDate);
        const previousSourceUrl = resolveEvidenceUrl(String(candidate?.previousSourceUrl || sourceUrl).trim());
        let previousSourceDate = exactEvidenceDate(candidate?.previousSourceDate || sourceDate);
        const previousPeriodEndDate = exactEvidenceDate(candidate?.previousPeriodEndDate);
        const currentPeriodEndDate = exactEvidenceDate(candidate?.currentPeriodEndDate);
        // Guidance grade: a missing date line no longer rejects a row. Use the indexed
        // date, else about 60 days after period end (never after the cutoff).
        let sourceDateEstimated = false;
        if (guidanceGrade) {
          if (!sourceDate && currentPeriodEndDate) {
            sourceDate = exactEvidenceDate(indexedSources.find(s => s.url === sourceUrl)?.published_at) || estimatedPublicationDate(currentPeriodEndDate, cutoff);
            sourceDateEstimated = Boolean(sourceDate);
          }
          if (!previousSourceDate || previousSourceUrl === sourceUrl) previousSourceDate = previousSourceUrl === sourceUrl ? sourceDate
            : (previousPeriodEndDate ? estimatedPublicationDate(previousPeriodEndDate, cutoff) : null);
        }
        let previousPeriod = normalizeFcsPeriodLabel(candidate?.previousPeriod,previousPeriodEndDate);
        let currentPeriod = normalizeFcsPeriodLabel(candidate?.currentPeriod,currentPeriodEndDate);
        // Guidance grade: the same printed heading over two dated columns ("Half Year Ended") is
        // named by its end dates instead (Sarda, 19 Nov 2026).
        if (guidanceGrade && previousPeriod && previousPeriod === currentPeriod && previousPeriodEndDate && currentPeriodEndDate && previousPeriodEndDate !== currentPeriodEndDate) {
          previousPeriod = `${previousPeriod} ${previousPeriodEndDate}`; currentPeriod = `${currentPeriod} ${currentPeriodEndDate}`;
        }
        // Balances as at a date are point-in-time comparisons, whatever the model labelled them.
        const comparisonBasis = normalizeComparisonBasis(mapping?.factor, mapping?.metric,
          String(candidate?.comparisonBasis || "").trim().toLowerCase());
        const consolidationBasis = String(candidate?.consolidationBasis || "").trim().toLowerCase();
        const quotedLabel = String(candidate?.quotedLabel || "").trim();
        let previousValue = Number(candidate?.previousValue);
        const currentValue = Number(candidate?.currentValue);
        const allowedForAlias = (fundamentalMetricRegistry.metrics as Record<string, any>)[mapping?.metric ?? '']?.allowed_units ?? [];
        // Guidance grade: unit spellings such as "Rs.in Lakhs" or "INR Crs" (19 Nov 2026).
        const unit = guidanceGrade ? guidanceUnitAlias(String(candidate?.unit || "").trim(), allowedForAlias) : String(candidate?.unit || "").trim();
        const previousUnit = guidanceGrade ? guidanceUnitAlias(String(candidate?.previousUnit || candidate?.unit || "").trim(), allowedForAlias) : String(candidate?.previousUnit || unit).trim();
        const anchor = anchors.length ? matchingAnchor(candidate, mapping) : null;
        let normalizedValues = normalizeFcsComparisonValues(previousUnit || anchor?.unit,unit || anchor?.unit,previousValue,currentValue,
          (fundamentalMetricRegistry.metrics as Record<string, any>)[mapping?.metric ?? '']?.allowed_units ?? []);
        // Guidance grade: volumes in "MMT" or "million cases" are fine when both periods use the same unit.
        let guidanceVolumeUnit = false;
        if (guidanceGrade && mapping) {
          const allowedUnits = (fundamentalMetricRegistry.metrics as Record<string, any>)[mapping.metric]?.allowed_units ?? [];
          if (!normalizedValues || !allowedUnits.includes(normalizedValues.unit)) {
            const volume = guidanceVolumeValues(mapping.metric, previousUnit, unit, previousValue, currentValue);
            if (volume) { normalizedValues = volume as any; guidanceVolumeUnit = true; }
          }
        }
        const resolvedUnit = normalizedValues?.unit || unit;
        // Distinct segments are distinct comparisons; keep each issuer segment row.
        const segmentLabel = mapping?.metric === "segment_revenue" ? `|${sourceLabelVariants(quotedLabel)[0] ?? ""}` : "";
        const key = `${mapping?.factor}|${mapping?.metric}|${previousPeriod}|${currentPeriod}${segmentLabel}`;
        const candidateSnapshot={previous_period:previousPeriod,current_period:currentPeriod,previous_period_end:previousPeriodEndDate,current_period_end:currentPeriodEndDate,previous_value:previousValue,current_value:currentValue,unit:resolvedUnit,original_unit:unit,original_previous_unit:previousUnit,original_previous_period:candidate?.previousPeriod,original_current_period:candidate?.currentPeriod,quoted_label:quotedLabel.slice(0,500),consolidation_basis:consolidationBasis,comparison_basis:comparisonBasis};
        let rejection: string | null = null;
        // The deterministic metric taxonomy is authoritative. Model-supplied factor
        // labels are advisory because otherwise valid metrics are often labelled
        // "operating" or "financial strength" instead of our internal IDs.
        if (!mapping || !(mapping.metric in fundamentalMetricRegistry.metrics)) rejection = "factor_mapping_mismatch";
        else if (!normalizedValues) rejection = "incompatible_or_unregistered_source_units";
        else if (!guidanceVolumeUnit && !(fundamentalMetricRegistry.metrics as Record<string, any>)[mapping.metric].allowed_units.includes(resolvedUnit)) rejection = "unregistered_metric_unit";
        else if (!anchor && !requestedFactors.includes(mapping.factor)) rejection = "factor_not_requested";
        else if (!sourceDate) rejection = "missing_exact_source_date";
        else if (!guidanceGrade && indexedSources.some(source => source.url === sourceUrl && source.published_at !== sourceDate)) rejection = "indexed_publication_date_mismatch";
        else if (guidanceGrade && (isExchangeHostUrl(sourceUrl) || isExchangeHostUrl(previousSourceUrl))) rejection = "exchange_host_excluded";
        else if (sourceDate > cutoff) rejection = "post_cutoff_evidence";
        else if (!previousSourceDate || previousSourceDate > cutoff
          || !isOfficialDossierSource(previousSourceUrl, trustedOfficialDomains)) rejection = "invalid_previous_document";
        else if (!guidanceGrade && indexedSources.some(source => source.url === previousSourceUrl && source.published_at !== previousSourceDate)) rejection = "previous_indexed_publication_date_mismatch";
        else if (!isOfficialDossierSource(sourceUrl, trustedOfficialDomains)
          && !/^https:\/\/vertexaisearch\.cloud\.google\.com\/grounding-api-redirect\//i.test(sourceUrl)) rejection = "unverified_source_domain";
        else if (!previousPeriod || !currentPeriod || previousPeriod === currentPeriod) rejection = "invalid_comparison_periods";
        else if (!previousPeriodEndDate || !currentPeriodEndDate || previousPeriodEndDate >= currentPeriodEndDate) rejection = "invalid_period_end_dates";
        else if (targetPeriodEnd && currentPeriodEndDate !== targetPeriodEnd
          && !(guidanceGrade && mapping.factor === "balance_sheet" && currentPeriodEndDate === latestHalfYearEnd(targetPeriodEnd))) rejection = "historical_target_period_mismatch";
        else if (!["same_quarter_prior_year", "year_to_date_prior_year", "sequential_quarter", "annual_prior_year", "point_in_time_prior_period"].includes(comparisonBasis)) rejection = "invalid_comparison_basis";
        else if (!ACCOUNTING_BASES.has(consolidationBasis)) rejection = "invalid_consolidation_basis";
        else if (requiredDefinitions.length && !requiredDefinitions.some((definition: any) =>
          definition.factor === mapping.factor && definition.metric === mapping.metric
          && (definition.unit === resolvedUnit || (guidanceGrade && (guidanceUnitKey(definition.unit) === guidanceUnitKey(resolvedUnit)
            // Rupee amounts in another scale (crore / million / lakh / billion) are the same measure (26 Nov 2026).
            || (guidanceCroresPerUnit(definition.unit) !== null && guidanceCroresPerUnit(resolvedUnit) !== null)
            || (process.env.FCS_LOCAL_PDF_DIR && sameUnitFamily(definition.unit, resolvedUnit)))))
          && (definition.consolidation_basis === consolidationBasis || (guidanceGrade && (guidanceBasisKey(definition.consolidation_basis) === guidanceBasisKey(consolidationBasis)
            || (process.env.FCS_LOCAL_PDF_DIR && sameBasis(definition.consolidation_basis, consolidationBasis)))))
          // Named segments are not filtered here: segments common to every
          // quarter are chosen afterwards (fcs-segment-alignment.ts).
          && definition.comparison_basis === comparisonBasis)) rejection = "historical_metric_definition_mismatch";
        else if (!quotedLabel) rejection = "missing_quoted_label";
        // Guidance grade: a label naming two lines joined by "+" means the model added them (Asian Energy net worth, 19 Nov 2026).
        // PDF-page reads: "API + (INR Mn)" is Cohance's own printed heading, so a label found in the filing is not a sum.
        else if (guidanceGrade && /\s\+\s/.test(quotedLabel) && !(process.env.FCS_PDF_PAGES === "true" && mapping.factor === "execution"
          && retrieval.documents.some(doc => doc.text.replace(/\s+/g, "").toLowerCase().includes(quotedLabel.replace(/\s+/g, "").toLowerCase())))) rejection = "guidance_summed_lines";
        else if (guidanceGrade && process.env.FCS_PDF_PAGES === "true" && mapping.factor === "execution") rejection = pdfPageRowProblem({ metric: mapping.metric, comparisonBasis,
          previousPeriod: String(candidate?.previousPeriod || ""), currentPeriod: String(candidate?.currentPeriod || ""), quotedLabel, previousValue, currentValue });
        if (rejection) { /* keep the first reason */ }
        // Owner decision: total debt is the issuer's own printed "Total Debt" line, never a model-made sum.
        // Guidance grade also accepts a printed total borrowings line (owner D2, 18 Nov 2026).
        else if (mapping.metric === "total_debt" && !isPrintedTotalDebtLabel(quotedLabel)
          && !(guidanceGrade && /borrowing|\bdebt\b/i.test(quotedLabel))) rejection = "total_debt_not_printed_line";
        else if (!Number.isFinite(previousValue) || !Number.isFinite(currentValue)) rejection = "invalid_numeric_values";
        else if (!resolvedUnit) rejection = "missing_unit";
        else if (!guidanceGrade && previousSourceUrl === sourceUrl && previousUnit !== unit) rejection = "mixed_units_same_document";
        else if (seen.has(key)) rejection = "duplicate_comparison";
        if (rejection || !normalizedValues) {
          diagnostics.push({ metric: mapping?.metric || candidate?.metricName || null, sourceUrl, outcome: rejection,candidate:candidateSnapshot });
          continue;
        }
        let verifiedUrl = sourceUrl;
        let verificationMethod = "direct_official_document";
        let documentSha256: string | null = null;
        let archivedDocumentUri: string | null = null;
        let mediaType: string | null = null;
        let contentLength: number | null = null;
        let previousDocument: { source_ref: string; source_date: string; document_sha256: string; archived_document_uri: string; media_type: string; content_length: number; text_source?: string } | null = null;
        let currentTextSource: string | undefined;
        let guidanceAssessment: ReturnType<typeof assessGuidanceRow> | null = null;
        try {
          const verification = await fetchEvidenceDocument(sourceUrl, {
            method: "GET", redirect: "follow", signal: AbortSignal.timeout(20_000),
            headers: { "user-agent": "AlphaSynth-Research/1.0" },
          });
          verifiedUrl = verification.url || sourceUrl;
          if (!verification.ok || !isOfficialDossierSource(verifiedUrl, trustedOfficialDomains)) throw new Error(`HTTP ${verification.status}`);
          const maximumBytes = 20 * 1024 * 1024;
          const declaredBytes = Number(verification.headers.get("content-length") || 0);
          if (declaredBytes > maximumBytes) throw new Error("document_too_large");
          const contentType = String(verification.headers.get("content-type") || "").toLowerCase();
          const bytes = Buffer.from(await verification.arrayBuffer());
          if (!bytes.length || bytes.length > maximumBytes) throw new Error("invalid_document_size");
          documentSha256 = createHash("sha256").update(bytes).digest("hex");
          mediaType = contentType || "application/octet-stream";
          contentLength = bytes.length;
          const retrievedCurrent = retrievedDocumentText(verifiedUrl, documentSha256);
          currentTextSource = retrievedCurrent?.textSource;
          const documentText = retrievedCurrent?.text || (contentType.includes("pdf") || /\.pdf(?:[?#]|$)/i.test(verifiedUrl)
            ? await extractPdfTextLocally(bytes, 40)
            : bytes.toString("utf8").replace(/<[^>]+>/g, " "));
          if (guidanceGrade) {
            // Guidance grade: broadly right is enough (±2% presence, sensible periods,
            // plausibility). The AI's stated units are accepted; no date-line check.
            let priorText: string | null = null;
            if (previousSourceUrl !== sourceUrl) {
              try {
                const priorResponse = await fetchEvidenceDocument(previousSourceUrl, { signal: AbortSignal.timeout(15_000) });
                const priorUrl = priorResponse.url || previousSourceUrl;
                if (!priorResponse.ok || isExchangeHostUrl(priorUrl) || !isOfficialDossierSource(priorUrl, trustedOfficialDomains)) throw new Error("previous_document_unavailable");
                const priorBytes = Buffer.from(await priorResponse.arrayBuffer());
                if (!priorBytes.length || priorBytes.length > maximumBytes) throw new Error("invalid_previous_document_size");
                const priorType = priorResponse.headers.get("content-type") || "application/octet-stream";
                const priorHash = createHash("sha256").update(priorBytes).digest("hex");
                const retrievedPrior = retrievedDocumentText(priorUrl, priorHash);
                priorText = retrievedPrior?.text || (priorType.includes("pdf") || /\.pdf(?:[?#]|$)/i.test(priorUrl)
                  ? await extractPdfTextLocally(priorBytes, 40) : priorBytes.toString("utf8").replace(/<[^>]+>/g, " "));
                const priorArchive = await archiveFundamentalReviewDocument(priorBytes, priorHash, priorType);
                if (priorArchive && previousSourceDate) previousDocument = { source_ref: priorUrl, source_date: previousSourceDate, document_sha256: priorHash,
                  archived_document_uri: priorArchive, media_type: priorType, content_length: priorBytes.length,
                  ...(retrievedPrior?.textSource ? { text_source: retrievedPrior.textSource } : {}) };
              } catch {
                diagnostics.push({ metric: mapping.metric, sourceUrl: previousSourceUrl, outcome: "guidance_previous_document_unavailable" });
              }
            }
            guidanceAssessment = assessGuidanceRow({ currentText: documentText, previousText: priorText,
              previousValue, currentValue, unit: resolvedUnit, comparisonBasis, metric: mapping.metric,
              previousPeriodEndDate: previousPeriodEndDate!, currentPeriodEndDate: currentPeriodEndDate! });
            if (!guidanceAssessment.accept) {
              diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: guidanceAssessment.reason, candidate: candidateSnapshot }); continue;
            }
            if (process.env.FCS_PDF_PAGES === "true" && mapping.factor === "execution") {
              const printed = printedValueStatus({ currentText: documentText, previousText: priorText, currentValue,
                previousValue: guidanceAssessment.correctedPreviousValue ?? previousValue, isPercent: /%|percent/i.test(resolvedUnit), isRupees: guidanceCroresPerUnit(resolvedUnit) !== null });
              if (printed === "not_printed") {
                diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: "pdf_pages_value_not_printed", candidate: candidateSnapshot }); continue;
              }
              if (printed === "computed_from_growth") diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: "earlier_value_computed_from_printed_growth", candidate: candidateSnapshot });
            }
            // The AI read the preceding-quarter column: use the same quarter last year instead.
            if (guidanceAssessment.correctedPreviousValue !== undefined) {
              diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: "guidance_column_corrected",
                ai_previous_value: previousValue, corrected_previous_value: guidanceAssessment.correctedPreviousValue });
              previousValue = guidanceAssessment.correctedPreviousValue;
              normalizedValues = guidanceVolumeUnit
                ? guidanceVolumeValues(mapping.metric, previousUnit, unit, previousValue, currentValue) as any
                : normalizeFcsComparisonValues(previousUnit, unit, previousValue, currentValue,
                  (fundamentalMetricRegistry.metrics as Record<string, any>)[mapping.metric]?.allowed_units ?? []);
              if (!normalizedValues) { diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: "guidance_column_correction_units_failed" }); continue; }
            }
            archivedDocumentUri = await archiveFundamentalReviewDocument(bytes, documentSha256, mediaType);
            if (!archivedDocumentUri) {
              diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: "immutable_archive_not_configured" }); continue;
            }
          } else {
          if (!sourceSupportsFcsUnit(documentText, unit)) {
            diagnostics.push({metric:mapping.metric,sourceUrl:verifiedUrl,outcome:'current_source_unit_not_verified',candidate:candidateSnapshot});continue;
          }
          if(!indexedSources.some(s=>s.url===sourceUrl&&s.published_at===sourceDate)
            && !publicationDateSupported(documentText,sourceDate!,currentPeriodEndDate!)) {
            diagnostics.push({metric:mapping.metric,sourceUrl:verifiedUrl,outcome:'publication_date_not_supported_by_document_header'});continue;
          }
          const currentAnchor = {
            metric_name: mapping.metric,
            quoted_label: quotedLabel,
            previous_period: previousSourceUrl === sourceUrl ? previousPeriod : currentPeriod,
            current_period: currentPeriod,
            previous_period_end_date: previousSourceUrl === sourceUrl ? previousPeriodEndDate : currentPeriodEndDate,
            current_period_end_date: currentPeriodEndDate,
            previous_value: previousSourceUrl === sourceUrl ? previousValue : currentValue,
            current_value: currentValue,
          };
          if (!documentSupportsAnchor(documentText, currentAnchor)) {
            diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: "source_values_not_verified",candidate:candidateSnapshot });
            continue;
          }
          archivedDocumentUri = await archiveFundamentalReviewDocument(bytes, documentSha256, mediaType);
          if (!archivedDocumentUri) {
            diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl, outcome: "immutable_archive_not_configured" });
            continue;
          }
          if (previousSourceUrl !== sourceUrl) {
            const priorResponse = await fetchEvidenceDocument(previousSourceUrl, { signal: AbortSignal.timeout(15_000) });
            const priorUrl = priorResponse.url || previousSourceUrl;
            if (!priorResponse.ok || !isOfficialDossierSource(priorUrl, trustedOfficialDomains)
              || Number(priorResponse.headers.get("content-length") || 0) > maximumBytes) throw new Error("previous_document_unavailable");
            const priorBytes = Buffer.from(await priorResponse.arrayBuffer());
            if (!priorBytes.length || priorBytes.length > maximumBytes) throw new Error("invalid_previous_document_size");
            const priorType = priorResponse.headers.get("content-type") || "application/octet-stream";
            const retrievedPrior = retrievedDocumentText(priorUrl, createHash("sha256").update(priorBytes).digest("hex"));
            const priorText = retrievedPrior?.text || (priorType.includes("pdf") || /\.pdf(?:[?#]|$)/i.test(priorUrl)
              ? await extractPdfTextLocally(priorBytes, 40) : priorBytes.toString("utf8").replace(/<[^>]+>/g, " "));
            if (!sourceSupportsFcsUnit(priorText, previousUnit)) {
              diagnostics.push({metric:mapping.metric,sourceUrl:priorUrl,outcome:'previous_source_unit_not_verified',candidate:candidateSnapshot});continue;
            }
            if(!indexedSources.some(s=>s.url===previousSourceUrl&&s.published_at===previousSourceDate)
              && !publicationDateSupported(priorText,previousSourceDate!,previousPeriodEndDate!)) {
              diagnostics.push({metric:mapping.metric,sourceUrl:priorUrl,outcome:'previous_publication_date_not_supported_by_document_header'});continue;
            }
            if (!documentSupportsAnchor(priorText, { metric_name: mapping.metric, quoted_label: quotedLabel,
              previous_period: previousPeriod, current_period: previousPeriod,
              previous_period_end_date: previousPeriodEndDate, current_period_end_date: previousPeriodEndDate,
              previous_value: previousValue, current_value: previousValue })) {
              diagnostics.push({ metric: mapping.metric, outcome: "previous_source_value_not_verified" }); continue;
            }
            const priorHash = createHash("sha256").update(priorBytes).digest("hex");
            const priorArchive = await archiveFundamentalReviewDocument(priorBytes, priorHash, priorType);
            if (!priorArchive) throw new Error("previous_archive_unavailable");
            previousDocument = { source_ref: priorUrl, source_date: previousSourceDate!, document_sha256: priorHash,
              archived_document_uri: priorArchive, media_type: priorType, content_length: priorBytes.length,
              ...(retrievedPrior?.textSource ? { text_source: retrievedPrior.textSource } : {}) };
          }
          }
        } catch {
          // NSE/BSE frequently block server-side PDF downloads. Permit a lower-
          // confidence fallback only when this exact official URL came from the
          // grounded source index and both values occur in the grounded research.
          const groundedOfficialSource = groundedSources.some((source: any) =>
            source.url === sourceUrl
            || (normalizeSourceLabel(source.title) === normalizeSourceLabel(rawSourceUrl)
              && source.url === indexedUrl));
          const resolvedOfficialUrl = isOfficialDossierSource(verifiedUrl, trustedOfficialDomains)
            ? verifiedUrl
            : sourceUrl;
          if (!groundedOfficialSource
            || !isOfficialDossierSource(resolvedOfficialUrl, trustedOfficialDomains)
            || !containsEvidenceValue(grounded.text || "", previousValue)
            || !containsEvidenceValue(grounded.text || "", currentValue)
            || !periodToken(grounded.text || "").includes(periodToken(previousPeriod))
            || !periodToken(grounded.text || "").includes(periodToken(currentPeriod))) {
            diagnostics.push({ metric: mapping.metric, sourceUrl, outcome: "official_url_not_retrievable" });
            continue;
          }
          // A grounded citation without downloaded bytes cannot satisfy the
          // immutable archive requirement, so it remains diagnostic-only.
          diagnostics.push({ metric: mapping.metric, sourceUrl: resolvedOfficialUrl, outcome: "official_source_not_archivable" });
          continue;
        }
        const hostname = new URL(verifiedUrl).hostname.toLowerCase();
        seen.add(key);
        rows.push({
          symbol: ticker, factor: mapping.factor, metric_name: mapping.metric,
          previous_period: previousPeriod, current_period: currentPeriod,
          previous_value: normalizedValues.previousValue, current_value: normalizedValues.currentValue,
          unit: resolvedUnit,
          source_previous_value: previousValue, source_current_value: currentValue,
          source_unit: unit, previous_source_unit: previousUnit,
          unit_conversion: `previous:${normalizedValues.previousConversion};current:${normalizedValues.currentConversion}`,
          source_type: hostname.endsWith("nseindia.com") ? "nse_filing" : hostname.endsWith("bseindia.com") ? "bse_filing" : "company_filing",
          source_ref: verifiedUrl, source_date: sourceDate, cutoff_date: cutoff,
          confidence: verificationMethod === "direct_official_document" ? 0.85 : 0.75,
          previous_period_end_date: previousPeriodEndDate,
          current_period_end_date: currentPeriodEndDate,
          comparison_basis: comparisonBasis,
          consolidation_basis: consolidationBasis,
          quoted_label: quotedLabel,
          document_sha256: documentSha256,
          archived_document_uri: archivedDocumentUri,
          media_type: mediaType,
          content_length: contentLength,
          previous_document: previousDocument,
          ...(currentTextSource ? { text_source: currentTextSource } : {}),
          ...(guidanceAssessment ? { evidence_grade: GUIDANCE_GRADE_LABEL, confidence: 0.6,
            guidance_check: { current_found: guidanceAssessment.currentFound, previous_found: guidanceAssessment.previousFound, source_date_estimated: sourceDateEstimated } } : {}),
        });
        diagnostics.push({ metric: mapping.metric, sourceUrl: verifiedUrl,
          outcome: guidanceAssessment ? "admitted_guidance_grade" : verificationMethod === "direct_official_document" ? "admitted" : "admitted_grounded_official_fallback" });
      }
      // Guidance grade: a "segment" equal to total revenue is the company total, not an Execution signal.
      if (guidanceGrade) {
        const totals = rows.filter(row => row.metric_name === "revenue");
        const close = (a: number, b: number) => Math.abs(a - b) <= Math.abs(b) * 0.01;
        for (let index = rows.length - 1; index >= 0; index--) {
          const row = rows[index];
          // Units may be spelt differently ("Rs.Cr" / "INR crore"); equal values on both sides decide it.
          // A "segment" labelled as the company total, or equal to total revenue in the current period,
          // is not an Execution signal (Nelco's "Revenue from operations" row: 19 Nov 2026 spot check).
          const totalLabel = /^(?:total\b|revenue from operations|income from operations|total (?:revenue|income)|net sales)/i.test(String(row.quoted_label || "").trim());
          const allTotals = rows.filter(r => r.metric_name === "revenue" || r.metric_name === "net_total_income");
          if (row.metric_name === "segment_revenue" && (totalLabel || allTotals.some(total => close(Number(row.current_value), Number(total.current_value))))) {
            diagnostics.push({ metric: "segment_revenue", sourceUrl: row.source_ref, outcome: "guidance_segment_equals_total_revenue" });
            rows.splice(index, 1);
          }
        }
      }
      // Guidance grade (19 Nov 2026): results PDFs often print revenue and profit but no margin line.
      // When Economics is missing, margin = printed profit / printed revenue from the same table.
      if (guidanceGrade && requestedFactors.includes("economics") && !rows.some(row => row.factor === "economics")) {
        const revenue = rows.find(row => row.metric_name === "revenue") || rows.find(row => row.metric_name === "net_total_income");
        for (const [profitMetric, marginMetric] of [["ebitda", "ebitda_margin"], ["pat", "pat_margin"]] as const) {
          const profit = rows.find(row => row.metric_name === profitMetric);
          if (!revenue || !profit) continue;
          const margin = computedMargin(
            { previous: Number(revenue.previous_value), current: Number(revenue.current_value), doc: revenue.source_ref, prevEnd: revenue.previous_period_end_date, curEnd: revenue.current_period_end_date, unit: revenue.unit },
            { previous: Number(profit.previous_value), current: Number(profit.current_value), doc: profit.source_ref, prevEnd: profit.previous_period_end_date, curEnd: profit.current_period_end_date, unit: profit.unit });
          if (!margin) continue;
          rows.push({ ...profit, factor: "economics", metric_name: marginMetric,
            previous_value: margin.previous, current_value: margin.current, unit: "percent",
            source_previous_value: margin.previous, source_current_value: margin.current, source_unit: "percent", previous_source_unit: "percent",
            unit_conversion: `computed:${profitMetric}/revenue`,
            quoted_label: `Computed from printed figures: ${profit.quoted_label} / ${revenue.quoted_label}`.slice(0, 500),
            guidance_check: { ...(profit.guidance_check || {}), computed_from: [profitMetric, "revenue"] } });
          diagnostics.push({ metric: marginMetric, sourceUrl: profit.source_ref, outcome: "guidance_margin_computed_from_printed_figures" });
          break;
        }
      }
      return res.json({ ticker, cutoff, method: `gemini_grounded_official_evidence_${researchMode}`, modelJsonRepaired, rows, diagnostics });
    } catch (error: any) {
      console.error(`[factor-evidence/${ticker}]`, error?.message || error);
      // Guidance grade (local only): return the error text so repeated failures can be diagnosed (RITES, 19 Nov 2026).
      return res.status(502).json({ error: "Grounded factor-evidence research failed.", ticker, rows: [],
        ...(fcsGuidanceGradeEnabled() ? { detail: String(error?.message || error).slice(0, 400) } : {}) });
    }
  });

  // ── Business Momentum (BMS) ────────────────────────────────────────────────
  // AlphaSynth-facing bridge to the deterministic Python Business Momentum
  // engine. The BMS engine remains the source of truth; AlphaSynth consumes
  // its already-calculated signals.
  app.get("/api/bms/watchlist", async (_req, res) => {
    const bmsBaseUrl = process.env.BMS_API_URL || "http://127.0.0.1:8000";

    try {
      const response = await fetch(`${bmsBaseUrl}/bms/watchlist/current`, {
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        throw new Error(`BMS service returned HTTP ${response.status}`);
      }

      const data = await response.json();

      return res.json({
        ...data,
        source: "business-momentum-engine",
      });
    } catch (error: any) {
      console.error("[bms] watchlist unavailable:", error?.message || error);

      return res.status(503).json({
        name: "Business Momentum Score",
        company_count: 0,
        companies: [],
        unavailable: true,
        message: "Business Momentum data is temporarily unavailable.",
      });
    }
  });

  app.get("/api/bms/lifecycle", async (_req, res) => {
    const bmsBaseUrl = process.env.BMS_API_URL || "http://127.0.0.1:8000";

    try {
      const response = await fetch(`${bmsBaseUrl}/bms/lifecycle/current`, {
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        throw new Error(`BMS lifecycle service returned HTTP ${response.status}`);
      }

      const data: any = await response.json();
      const monitoredCompanies = Array.isArray(data?.companies) ? data.companies : [];
      const evaluatedCompanies = monitoredCompanies.map((company: any) => {
        const factorAnalysis = Array.isArray(company?.fresh_drivers)
          ? factorAnalysisFromResearchContext(company)
          : normalizeBmsFactorAnalysis(company);
        return {
          ...company,
          factor_analysis: factorAnalysis,
          publication_eligibility: assessBmsPublicationEligibility(factorAnalysis),
        };
      });
      const companies = evaluatedCompanies.filter((company: any) =>
        company.publication_eligibility.scorePublishable,
      );
      const stageCounts = {
        watch: companies.filter((company: any) => company.lifecycle_stage === "WATCH" && !company.fading_warning).length,
        emerging: companies.filter((company: any) => company.lifecycle_stage === "EMERGING" && !company.fading_warning).length,
        building: companies.filter((company: any) => company.lifecycle_stage === "BUILDING" && !company.fading_warning).length,
        established: companies.filter((company: any) => company.lifecycle_stage === "ESTABLISHED" && !company.fading_warning).length,
        outside: companies.filter((company: any) => company.lifecycle_stage === "OUTSIDE" && !company.fading_warning).length,
        fading_warnings: companies.filter((company: any) => Boolean(company.fading_warning)).length,
      };

      return res.json({
        ...data,
        company_count: companies.length,
        monitored_company_count: Number(data?.monitored_company_count) || monitoredCompanies.length,
        excluded_company_count: Number(data?.excluded_company_count) || (monitoredCompanies.length - companies.length),
        stage_counts: stageCounts,
        companies,
        lifecycle_as_of: data?.lifecycle_as_of || BMS_LIFECYCLE_FREEZE_DATE,
        factor_schema: BMS_FACTOR_SCHEMA_DESCRIPTION,
        publication_policy: BMS_PUBLICATION_POLICY,
        source: "business-momentum-engine",
      });
    } catch (error: any) {
      console.error("[bms] lifecycle unavailable:", error?.message || error);

      return res.status(503).json({
        name: "Business Momentum Lifecycle",
        company_count: 0,
        stage_counts: {
          watch: 0,
          emerging: 0,
          building: 0,
          established: 0,
          outside: 0,
          fading_warnings: 0,
        },
        companies: [],
        unavailable: true,
        message: "Business Momentum lifecycle data is temporarily unavailable.",
      });
    }
  });

  app.get("/api/bms/factor-schema", (_req, res) => {
    return res.json(BMS_FACTOR_SCHEMA_DESCRIPTION);
  });

  // Published on-demand reports (worker list, cached 60 s). Shared by the publication list and the
  // preflight, so a company whose latest quarter is already published is not offered a repeat review.
  let publishedReviewListCache:{checkedAt:number;payload:any}|null=null;
  async function publishedReviewList(timeoutMs=60_000):Promise<any>{
    if(publishedReviewListCache && Date.now()-publishedReviewListCache.checkedAt<60_000)return publishedReviewListCache.payload;
    const statusUrl=process.env.FUNDAMENTAL_REVIEW_STATUS_URL;
    if(!statusUrl)throw Object.assign(new Error("Published-review list is not configured."),{notConfigured:true});
    const url=new URL(statusUrl);url.pathname="/internal/fundamental-review/publications";url.search="";
    // The private worker can cold-start after an idle period. Publication
    // summaries are read-only, so allow enough time for that first lookup
    // instead of making the library silently fall back to stale rows.
    const response=await fetch(url,{headers:await fundamentalReviewGatewayHeaders(statusUrl),signal:AbortSignal.timeout(timeoutMs)});
    if(!response.ok)throw new Error("Publication-list lookup failed");
    const payload:any=await response.json();if(!Array.isArray(payload.publications))throw new Error("Invalid publication list");
    publishedReviewListCache={checkedAt:Date.now(),payload};return payload;
  }
  /** Best effort for the preflight: the last good list, else none (the request gate then behaves as before). */
  async function currentPublications(timeoutMs:number):Promise<PublishedReviewSummary[]>{
    try{return (await publishedReviewList(timeoutMs)).publications;}
    catch(error:any){console.error("[fundamental-review] preflight publication check failed:",error?.message||error);return publishedReviewListCache?.payload?.publications||[];}
  }

  app.get("/api/bms/fundamental-review/capabilities", async (_req, res) => {
    const requestConfigured = Boolean(process.env.FUNDAMENTAL_REVIEW_REQUEST_WEBHOOK_URL);
    const statusConfigured = Boolean(process.env.FUNDAMENTAL_REVIEW_STATUS_URL);
    const publicRequestsEnabled = process.env.FUNDAMENTAL_REVIEW_PUBLIC_REQUESTS_ENABLED === "true";
    const configuredSymbols = fundamentalReviewSupportedSymbols();
    const requestScope = fundamentalReviewRequestScope();
    const preflight = runtimeFcsPreflightSnapshot(await currentPublications(10_000));
    const supportedSymbols = preflight.priorityBatch.records.filter((record) => record.requestEnabled).map((record) => record.symbol);
    const supportedSymbolCount = supportedSymbols.length;
    const available = requestConfigured && statusConfigured && publicRequestsEnabled && supportedSymbolCount > 0;
    return res.json({
      available,
      requestConfigured,
      statusConfigured,
      publicRequestsEnabled,
      requestScope,
      supportedSymbols,
      supportedSymbolCount,
      scopeMessage: supportedSymbolCount
        ? `New FCS requests are enabled for ${supportedSymbolCount} large- and mid-cap companies in the controlled beta. Starting a review does not guarantee a report; a score is published only when original issuer or exchange documents pass all four V2 evidence gates.`
        : `Preflight covers ${preflight.summary.total} priority companies, but no new request currently has verified current/comparable four-factor evidence. ${preflight.summary.byStatus.report_ready} published reports remain available.`,
      activationState: available ? "available" : "not_activated",
      unavailableReason: available
        ? null
        : "New FCS processing is not yet activated. Existing published FCS reports remain available.",
      durableRuntimeConfigured: fundamentalReviewRuntimeConfigured(),
      tapetideConfigured: tapetideFcsConfigured(),
      preflightSummary: preflight.summary,
      configuredSymbolCount: requestScope === "radar_universe" ? momentumRadarSymbols().size : configuredSymbols.length,
      expectedMinutes: { minimum: 10, maximum: 15 },
      currentScoreAvailableBeforeLifecycle: true,
      lifecycleRequiresComparableCheckpoints: 3,
    });
  });

  app.get("/api/bms/fundamental-review/preflight", async (req, res) => {
    const symbol = cleanFundamentalReviewSymbol(req.query.symbol);
    res.setHeader("Cache-Control", "public, max-age=300");
    const publications = await currentPublications(10_000);
    if (symbol) return res.json(runtimeFcsPreflightForSymbol(symbol, publications));
    return res.json(runtimeFcsPreflightSnapshot(publications));
  });

  // Durable worker endpoints. In production these are invoked through Cloud
  // Tasks and protected by Cloud Run IAM plus the shared internal token. They
  // are deliberately separate from the public gateway above so a request is
  // acknowledged only after Firestore persistence and successful enqueueing.
  app.post("/internal/fundamental-review/evidence", async (req, res) => {
    if (!hasFundamentalReviewInternalAccess(req)) return res.status(401).json({ error: "Unauthorized." });
    const symbol = cleanFundamentalReviewSymbol(req.body?.ticker || req.body?.symbol);
    if (!symbol) return res.status(400).json({ error: "A valid company symbol is required." });
    const provider = getCanonicalEvidenceProvider();
    const canonical = provider?.(symbol);
    const evidenceCutoff = String(req.body?.information_cutoff || new Date().toISOString().slice(0, 10));
    const targetPeriodEnd = String(req.body?.target_period_end || "");
    if (targetPeriodEnd && (!/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(targetPeriodEnd) || targetPeriodEnd > evidenceCutoff)) {
      return res.status(400).json({ error: "Invalid historical target period." });
    }
    if (canonical?.candidates?.length) {
      const documents = new Map(canonical.documents.map((document: any) => [document.document_id, document] as const));
      const requiredDefinitions = Array.isArray(req.body?.required_metric_definitions) ? req.body.required_metric_definitions : [];
      const candidates = canonical.candidates.filter((candidate: any) => (!targetPeriodEnd || candidate.current_period?.end_date === targetPeriodEnd)
        && (!requiredDefinitions.length || requiredDefinitions.some((definition: any) =>
          definition.factor === candidate.factor_id && definition.metric === candidate.canonical_metric_id
          && definition.unit === candidate.canonical_unit && definition.comparison_basis === candidate.comparison_basis
          && definition.consolidation_basis === candidate.previous_consolidation_basis
          && definition.consolidation_basis === candidate.current_consolidation_basis))
        && candidate.current_period?.end_date <= evidenceCutoff
        && String(candidate.information_cutoff || "").slice(0, 10) <= evidenceCutoff
        && [candidate.previous_document_id, candidate.current_document_id].every((id) => {
          const document: any = documents.get(id);
          return document?.published_at && String(document.published_at).slice(0, 10) <= evidenceCutoff;
        }));
      // A frozen approval is not proof that it represents today's latest results.
      // Reuse it for its original cutoff or an explicitly requested historical quarter.
      if (new Set(candidates.map((candidate: any) => candidate.factor_id)).size === 4
          && (targetPeriodEnd || candidates.every((candidate: any) => String(candidate.information_cutoff).slice(0, 10) === evidenceCutoff))) {
        return res.json({ ...canonical, candidates });
      }
    }

    const dynamicEvidenceUrl = String(process.env.FUNDAMENTAL_REVIEW_DYNAMIC_EVIDENCE_URL || "").trim();
    if (!dynamicEvidenceUrl) {
      return res.status(503).json({
        error: "No approved canonical evidence exists and dynamic evidence retrieval is not configured.",
        code: "FUNDAMENTAL_REVIEW_DYNAMIC_EVIDENCE_NOT_CONFIGURED",
      });
    }
    // Source policy (19 Oct 2026): with Tapetide configured, Earnings and
    // Economics come from its structured quarterly financials (disclosed as not
    // cross-verified with NSE/BSE); official extraction covers the other two.
    const providerSourced = tapetideFcsConfigured();
    const companyName = String(req.body?.company_name || symbol);
    const requiredDefinitions = Array.isArray(req.body?.required_metric_definitions) ? req.body.required_metric_definitions : null;
    const requestOfficial = async (factors: string[], target: string) => {
      const response = await fetch(dynamicEvidenceUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(process.env.DOSSIER_INTERNAL_TOKEN ? { "x-dossier-token": process.env.DOSSIER_INTERNAL_TOKEN } : {}),
        },
        body: JSON.stringify({
          ticker: symbol,
          company_name: companyName,
          sector: String(req.body?.sector || "Unclassified"),
          information_cutoff: evidenceCutoff,
          target_period_end: target || undefined,
          required_metric_definitions: requiredDefinitions
            ? requiredDefinitions.filter((definition: any) => factors.includes(definition?.factor))
            : undefined,
          missing_factor_ids: factors,
        }),
        signal: AbortSignal.timeout(12 * 60_000),
      });
      const payload: any = await response.json().catch(() => ({}));
      if (!response.ok) return { ok: false as const, status: response.status, factors, target };
      return { ok: true as const, factors, target, evidence: canonicalizeDynamicEvidence({
        ...payload,
        ticker: symbol,
        company_name: companyName,
        information_cutoff: String(req.body?.information_cutoff || payload?.cutoff || ""),
      }) };
    };
    try {
      if (!providerSourced) {
        // only_factors (27 Nov 2026, research runs): read just these factors, e.g. ["execution"] when NSE XBRL covers the rest.
        const onlyFactors = Array.isArray(req.body?.only_factors) ? req.body.only_factors.filter((f: any) => ["earnings", "economics", "execution", "balance_sheet"].includes(f)) : [];
        const result = await requestOfficial(onlyFactors.length ? onlyFactors : ["earnings", "economics", "execution", "balance_sheet"], targetPeriodEnd);
        if (!result.ok) {
          return res.status(502).json({
            error: "Dynamic official-document evidence retrieval failed.",
            code: "FUNDAMENTAL_REVIEW_DYNAMIC_EVIDENCE_FAILED",
            upstreamStatus: result.status,
          });
        }
        return res.json(result.evidence);
      }

      // The provider's latest reported quarter sets the target, so official
      // extraction is asked for exactly that quarter.
      const tapetideClient = new TapetideMcpClient();
      const usageAtStart = { ...TapetideMcpClient.usage };
      const provider = await fetchTapetideQuarterlyFinancials({ symbol, client: tapetideClient });
      const quotaHit = (items: any[] | undefined) => (items || []).some((item: any) => item?.outcome === "tapetide_quota_exhausted");
      // Free plan (owner policy): at the daily limit stop here; the official fallback would only spend model and crawl credits.
      if (quotaHit(provider.diagnostics)) return res.json({ candidates: [], documents: [], validations: [],
        diagnostics: [...provider.diagnostics, { outcome: "tapetide_quota_exhausted", detail: "daily limit reached before any evidence; nothing else was attempted" }] });
      const target = targetPeriodEnd || latestProviderQuarter(provider.observations, evidenceCutoff) || "";
      const noEvidence = () => ({ candidates: [] as any[], documents: [] as any[], validations: [] as any[], diagnostics: [] as any[] });
      const archiveSnapshot = async (bytes: Buffer, mediaType: string) => {
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        return archiveFundamentalReviewDocument(bytes, sha256, mediaType).catch((error) => {
          console.error("[fundamental-review] provider snapshot archive failed:", error?.message || error);
          return null;
        });
      };
      // Beta source policy (21 Oct 2026): Balance Sheet from Tapetide's latest
      // annual balance sheet; Execution from Tapetide-parsed company documents.
      // Official extraction runs only for whichever of the two is still missing.
      const balance = target ? await fetchTapetideAnnualBalanceSheet({ symbol, client: tapetideClient }) : null;
      const balanceEvidence = balance?.payloadBytes
        ? tapetideBalanceSheetEvidence({ symbol, companyName, cutoff: evidenceCutoff, targetPeriodEnd: target,
          observations: balance.observations, payloadBytes: balance.payloadBytes,
          archiveUri: await archiveSnapshot(balance.payloadBytes, "application/json") })
        : noEvidence();
      balanceEvidence.diagnostics.unshift(...(balance?.diagnostics || []));
      const documentEvidence = target
        ? await tapetideExecutionEvidence({ symbol, companyName, cutoff: evidenceCutoff, targetPeriodEnd: target,
          // History must reuse the current quarter's Execution metric so the series is like-for-like.
          metrics: executionMetricDefinitions().filter((definition) => !requiredDefinitions?.some((item: any) => item?.factor === "execution")
            || requiredDefinitions.some((item: any) => item?.factor === "execution" && item?.metric === definition.metric)),
          callTool: (name, args) => tapetideClient.callTool(name, args),
          extract: extractExecutionRowsFromDocument, extractValues: extractExecutionValuesFromDocument, fetchText: fetchTapetideMarkdown,
          labelHints: (requiredDefinitions ?? []).filter((item: any) => item?.factor === "execution")
            .map((item: any) => String(item?.label_hint || item?.source_label || "")).filter(Boolean),
          archive: (bytes, sha256) => archiveFundamentalReviewDocument(bytes, sha256, "text/markdown").catch(() => null) })
        : noEvidence();
      const officialFactors = quotaHit(documentEvidence.diagnostics) || quotaHit(balanceEvidence.diagnostics) ? []
        : [...(documentEvidence.candidates.length ? [] : ["execution"]), ...(balanceEvidence.candidates.length ? [] : ["balance_sheet"])];
      // Reg. 33: June/December results carry no balance sheet, so an official
      // Balance Sheet is read from the latest half-year (March/September) results.
      const balanceSheetTarget = target && officialFactors.includes("balance_sheet") ? balanceSheetPeriodEnd(target) : "";
      const officialRequests = !officialFactors.length ? []
        : balanceSheetTarget && balanceSheetTarget !== target
          ? [...(officialFactors.includes("execution") ? [requestOfficial(["execution"], target)] : []),
            requestOfficial(["balance_sheet"], balanceSheetTarget)]
          : [requestOfficial(officialFactors, target)];
      const officialResults = await Promise.all(officialRequests);
      if (officialResults.length && officialResults.every((result) => !result.ok)
          && !documentEvidence.candidates.length && !balanceEvidence.candidates.length) {
        return res.status(502).json({
          error: "Dynamic official-document evidence retrieval failed.",
          code: "FUNDAMENTAL_REVIEW_DYNAMIC_EVIDENCE_FAILED",
          upstreamStatus: officialResults.map((result) => (result.ok ? 200 : result.status)),
        });
      }
      const official = { candidates: [] as any[], documents: [] as any[], validations: [] as any[], diagnostics: [] as any[] };
      for (const result of officialResults) {
        if (!result.ok) {
          official.diagnostics.push({ outcome: "official_evidence_request_failed", factors: result.factors,
            target_period_end: result.target || null, upstream_status: result.status });
          continue;
        }
        official.candidates.push(...result.evidence.candidates);
        official.documents.push(...result.evidence.documents.filter((document: any) =>
          !official.documents.some((existing) => existing.document_id === document.document_id)));
        official.validations.push(...result.evidence.validations);
        official.diagnostics.push(...result.evidence.diagnostics.map((diagnostic: any) =>
          ({ ...diagnostic, requested_factors: result.factors, target_period_end: result.target || null })));
      }
      if (balanceSheetTarget && balanceSheetTarget !== target) official.diagnostics.push({
        outcome: "balance_sheet_from_latest_half_year", quarter_end: target, balance_sheet_end: balanceSheetTarget });
      const archiveUri = provider.payloadBytes ? await archiveSnapshot(provider.payloadBytes, "application/json") : null;
      const providerEvidence = provider.payloadBytes
        ? tapetideCanonicalEvidence({ symbol, companyName, cutoff: evidenceCutoff, targetPeriodEnd: target,
          observations: provider.observations, payloadBytes: provider.payloadBytes, archiveUri })
        : noEvidence();
      providerEvidence.diagnostics.unshift(...provider.diagnostics);
      // One provider bundle: Earnings/Economics + annual Balance Sheet + document Execution.
      for (const part of [balanceEvidence, documentEvidence]) {
        providerEvidence.candidates.push(...part.candidates);
        providerEvidence.documents.push(...part.documents);
        providerEvidence.validations.push(...part.validations);
        providerEvidence.diagnostics.push(...part.diagnostics);
      }
      // Approximate for this request (concurrent requests share the counters).
      providerEvidence.diagnostics.push({ outcome: "tapetide_usage", network_calls: TapetideMcpClient.usage.networkCalls - usageAtStart.networkCalls,
        cache_hits: TapetideMcpClient.usage.cacheHits - usageAtStart.cacheHits });
      return res.json(mergeProviderEvidence(preferStandardMetrics(official), providerEvidence));
    } catch (error: any) {
      console.error("[fundamental-review] dynamic evidence failed:", error?.message || error);
      return res.status(502).json({
        error: "Dynamic official-document evidence retrieval could not be completed.",
        code: "FUNDAMENTAL_REVIEW_DYNAMIC_EVIDENCE_UNAVAILABLE",
        // Guidance grade (local only): the cause, for diagnosis (RITES, 19 Nov 2026).
        ...(fcsGuidanceGradeEnabled() ? { detail: String(error?.message || error).slice(0, 400) } : {}),
      });
    }
  });

  // n8n calls this protected gateway rather than storing a provider token in
  // an exported workflow. Values remain candidate hints and cannot enter the
  // deterministic scorer until the official-document evidence route verifies
  // period, value, unit and accounting basis.
  app.post("/internal/fundamental-review/provider-candidates", async (req, res) => {
    if (!hasFcsEvidenceOrchestratorAccess(req)) return res.status(401).json({ error: "Unauthorized." });
    const symbol = cleanFundamentalReviewSymbol(req.body?.ticker || req.body?.symbol);
    const cutoff = String(req.body?.information_cutoff || new Date().toISOString().slice(0, 10));
    if (!symbol || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff)) return res.status(400).json({ error: "A valid symbol and cutoff are required." });
    const snapshot = await fetchTapetideFinancialCandidates({ symbol, cutoff });
    return res.status(snapshot.configured ? 200 : 503).json({
      ...snapshot,
      publicationEligible: false,
      nextAction: "verify_against_original_issuer_or_exchange_document",
    });
  });

  app.get("/api/bms/momentum-radar", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const validate = (payload: any) => {
      if (!payload || !Array.isArray(payload.companies) || !payload.companies.length) throw new Error("Momentum Radar payload has no companies");
      if (!payload.generated_at || !payload.market_data?.as_of_date) throw new Error("Momentum Radar payload is missing freshness metadata");
      if (Number(payload.universe?.scanned) !== payload.companies.length) throw new Error("Momentum Radar universe count does not match companies");
      return payload;
    };
    try {
      const payload = validate(await readCloudMomentumRadar());
      return res.json({ ...payload, runtime_source: "cloud_daily_snapshot" });
    } catch (error: any) {
      console.error("momentum-radar cloud read failed; serving bundled safety copy:", error?.message || error);
      try {
        const fallbackPath = path.join(process.cwd(), "src", "data", "bmsMomentumRadarExpanded.json");
        const payload = validate(JSON.parse(fs.readFileSync(fallbackPath, "utf8")));
        return res.json({ ...payload, runtime_source: "bundled_fallback", refresh_warning: "The daily cloud snapshot is unavailable; this is the last bundled verified snapshot." });
      } catch {
        return res.status(503).json({ error: "Momentum Radar data is temporarily unavailable" });
      }
    }
  });

  app.post("/internal/fundamental-review/request", async (req, res) => {
    if (!hasFundamentalReviewInternalAccess(req)) return res.status(401).json({ error: "Unauthorized." });
    const symbol = cleanFundamentalReviewSymbol(req.body?.symbol);
    if (!symbol) return res.status(400).json({ error: "A valid company symbol is required." });
    const informationCutoff = String(req.body?.information_cutoff || new Date().toISOString().slice(0, 10));
    if (isUnsupportedFinancialSector({ companyName: String(req.body?.company_name || ""), sector: radarSector(symbol) })) {
      return res.status(409).json({ error: FINANCIAL_SECTOR_NOT_SUPPORTED_MESSAGE, code: "FUNDAMENTAL_REVIEW_SECTOR_NOT_SUPPORTED" });
    }
    try {
      const job = await getFundamentalReviewService().request({
        symbol,
        companyName: String(req.body?.company_name || symbol),
        informationCutoff,
      });
      return res.status(job.status === "queued" ? 202 : 200).json({ job });
    } catch (error: any) {
      console.error("[fundamental-review] durable request failed:", error?.message || error);
      return res.status(503).json({
        error: "The review could not be durably recorded and queued. No start is being claimed.",
        code: "FUNDAMENTAL_REVIEW_DURABLE_REQUEST_FAILED",
      });
    }
  });

  app.post("/internal/fundamental-review/source-identity", async (req,res) => {
    if (!hasFundamentalReviewInternalAccess(req)) return res.status(401).json({error:'Unauthorized.'});
    const symbol=cleanFundamentalReviewSymbol(req.body?.symbol);
    const companyName=String(req.body?.company_name||'').trim();
    const sourceUrl=String(req.body?.source_url||'').trim();
    if(!symbol||companyName.length<5||companyName.length>180||sourceUrl.length>2048)return res.status(400).json({error:'Invalid identity request.'});
    try {
      const identity=await verifyDirectIssuerIdentity({ticker:symbol,companyName,sourceUrl,fetchImpl:officialDocumentFetch});
      if(req.body?.scan_current_sources===true&&identity.verified)return res.json({...identity,issuerIndex:await discoverIssuerIndexLinks(identity.proofs.map(proof=>proof.domain),officialDocumentFetch)});
      return res.json(identity);
    }
    catch { return res.status(400).json({error:'The official identity source could not be checked.'}); }
  });

  app.get("/internal/fundamental-review/status", async (req, res) => {
    if (!hasFundamentalReviewInternalAccess(req)) return res.status(401).json({ error: "Unauthorized." });
    const symbol = cleanFundamentalReviewSymbol(req.query.symbol);
    if (!symbol) return res.status(400).json({ error: "A valid company symbol is required." });
    try {
      const job = await getFundamentalReviewService().status(symbol);
      return job ? res.json({ job }) : res.status(404).json({ error: "No Fundamental Change Review has been requested." });
    } catch (error: any) {
      console.error("[fundamental-review] durable status failed:", error?.message || error);
      return res.status(503).json({ error: "Review status is temporarily unavailable." });
    }
  });

  app.get("/internal/fundamental-review/publications", async (req,res)=>{
    if(!hasFundamentalReviewInternalAccess(req))return res.status(401).json({error:"Unauthorized."});
    try {return res.json({publications:await getFundamentalReviewService().publications()});}
    catch {return res.status(503).json({error:"Published-review list is temporarily unavailable."});}
  });
  app.get("/api/bms/fundamental-review/publications",async (_req,res)=>{
    res.setHeader("Cache-Control","no-store");
    try {
      return res.json(await publishedReviewList());
    } catch(error:any) {
      if(error?.notConfigured)return res.status(503).json({error:"Published-review list is not configured."});
      console.error("[fundamental-review] publication-list lookup failed:",error?.message||error);
      // A previously verified list is safer than reverting the UI to older
      // static rows during a transient worker restart.
      if(publishedReviewListCache)return res.json({...publishedReviewListCache.payload,stale:true,warning:"Latest publication check is temporarily unavailable."});
      return res.status(503).json({error:"Could not check new published reports. Earlier reports remain available."});
    }
  });

  app.post("/internal/fundamental-review/execute", async (req, res) => {
    if (!hasFundamentalReviewInternalAccess(req)) return res.status(401).json({ error: "Unauthorized." });
    const symbol = cleanFundamentalReviewSymbol(req.body?.symbol);
    const jobId = String(req.body?.jobId || req.body?.job_id || "").trim();
    if (!symbol || !jobId) return res.status(400).json({ error: "A valid jobId and symbol are required." });
    try {
      const job = await getFundamentalReviewService().execute({ jobId, symbol });
      return res.json({ job });
    } catch (error: any) {
      console.error("[fundamental-review] worker dispatch failed:", error?.message || error);
      return res.status(500).json({ error: "The review worker could not process this task." });
    }
  });

  // User-initiated Fundamental Change Review gateway. The durable worker is
  // deliberately external (n8n/Cloud Tasks) so a Cloud Run instance restart
  // cannot lose a 10–15 minute evidence job. This bridge fails closed when the
  // worker is not configured; the UI must never pretend that a job started.
  app.post("/api/bms/fundamental-review/request", async (req, res) => {
    const symbol = cleanFundamentalReviewSymbol(req.body?.symbol);
    const companyName = String(req.body?.company_name || symbol).trim();
    if (!symbol) return res.status(400).json({ error: "A valid company symbol is required." });

    if (isUnsupportedFinancialSector({ companyName, sector: radarSector(symbol) })) {
      return res.status(409).json({ error: FINANCIAL_SECTOR_NOT_SUPPORTED_MESSAGE, code: "FUNDAMENTAL_REVIEW_SECTOR_NOT_SUPPORTED" });
    }
    const preflight = runtimeFcsPreflightForSymbol(symbol, await currentPublications(30_000));
    if (preflight.status === "report_ready") {
      return res.status(409).json({
        error: "A published four-factor FCS already exists. Open the existing report instead of starting a paid review.",
        code: "FUNDAMENTAL_REVIEW_ALREADY_PUBLISHED",
        preflight,
      });
    }
    if (!preflight.requestEnabled) {
      return res.status(409).json({
        error: "A new FCS request is not enabled because current and comparable evidence has not passed the company-specific four-factor preflight. Deep Dive remains available.",
        code: "FUNDAMENTAL_REVIEW_PREFLIGHT_NOT_READY",
        preflight,
      });
    }

    const supportedSymbols = fundamentalReviewSupportedSymbols();
    if (!fundamentalReviewSymbolEnabled(symbol)) {
      return res.status(409).json({
        error: fundamentalReviewRequestScope() === "radar_universe"
          ? "This symbol is outside the scanned NSE Momentum Radar universe. No job was started."
          : "New FCS processing for this company is not enabled in the controlled beta. No job was started.",
        code: "FUNDAMENTAL_REVIEW_SYMBOL_NOT_ENABLED",
        supportedSymbols,
      });
    }

    const requestUrl = process.env.FUNDAMENTAL_REVIEW_REQUEST_WEBHOOK_URL;
    if (!requestUrl || process.env.FUNDAMENTAL_REVIEW_PUBLIC_REQUESTS_ENABLED !== "true") {
      return res.status(503).json({
        error: "New Fundamental Change Review processing is not activated on this deployment. No job was started.",
        code: "FUNDAMENTAL_REVIEW_WORKER_NOT_CONFIGURED",
      });
    }

    try {
      const headers = await fundamentalReviewGatewayHeaders(requestUrl, true);
      const response = await fetch(requestUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          symbol,
          company_name: companyName,
          requested_at: new Date().toISOString(),
          information_cutoff: new Date().toISOString().slice(0, 10),
          source: "alphasynth-momentum-radar",
          required_factors: ["earnings", "economics", "execution", "balance_sheet"],
          lifecycle_after_score: true,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const payload: any = await response.json().catch(() => ({}));
      if (!response.ok) {
        return res.status(response.status).json({
          error: payload?.error || "The Fundamental Change Review worker rejected the request. No new job was started.",
          code: payload?.code || "FUNDAMENTAL_REVIEW_REQUEST_REJECTED",
        });
      }
      const job = normalizeFundamentalReviewJob(payload?.job || payload, { symbol, companyName });
      if (!job.jobId || job.status === "not_started") {
        return res.status(502).json({
          error: "The review worker did not return a valid durable job acknowledgement. No start is being claimed.",
          code: "INVALID_FUNDAMENTAL_REVIEW_ACKNOWLEDGEMENT",
        });
      }
      return res.status(response.status === 200 ? 200 : 202).json({ job });
    } catch (error: any) {
      console.error("[fundamental-review] request failed:", error?.message || error);
      return res.status(502).json({
        error: "The Fundamental Change Review worker could not be reached. No start is being claimed.",
        code: "FUNDAMENTAL_REVIEW_WORKER_UNAVAILABLE",
      });
    }
  });

  app.get("/api/bms/fundamental-review/status/:symbol", async (req, res) => {
    const symbol = cleanFundamentalReviewSymbol(req.params.symbol);
    if (!symbol) return res.status(400).json({ error: "A valid company symbol is required." });
    const statusUrl = process.env.FUNDAMENTAL_REVIEW_STATUS_URL;
    if (!statusUrl) {
      return res.status(503).json({
        error: "Fundamental Change Review status is not configured on this deployment.",
        code: "FUNDAMENTAL_REVIEW_STATUS_NOT_CONFIGURED",
      });
    }
    try {
      const url = new URL(statusUrl);
      url.searchParams.set("symbol", symbol);
      const headers = await fundamentalReviewGatewayHeaders(statusUrl);
      // A private Cloud Run worker may be starting from zero instances.
      // Status reads are read-only: allow startup without resubmitting the job.
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
      const payload: any = await response.json().catch(() => ({}));
      if (!response.ok) return res.status(response.status).json({ error: payload?.error || "Review status is unavailable." });
      return res.json({ job: publicFundamentalReviewJob(payload?.job || payload, { symbol }) });
    } catch (error: any) {
      console.error("[fundamental-review] status failed:", error?.message || error);
      return res.status(502).json({ error: "Review status is temporarily unavailable." });
    }
  });

  app.get("/api/bms/fundamental-review/result/:symbol", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const symbol = cleanFundamentalReviewSymbol(req.params.symbol);
    if (!symbol) return res.status(400).json({ error: "A valid company symbol is required." });
    const statusUrl = process.env.FUNDAMENTAL_REVIEW_STATUS_URL;
    if (!statusUrl) return res.status(503).json({ error: "Review results are not configured on this deployment." });
    try {
      const url = new URL(statusUrl);
      url.searchParams.set("symbol", symbol);
      const response = await fetch(url, { headers: await fundamentalReviewGatewayHeaders(statusUrl), signal: AbortSignal.timeout(30_000) });
      const payload: any = await response.json().catch(() => ({}));
      if (!response.ok) return res.status(response.status).json({ error: "The review result could not be loaded." });
      const record = payload.job || payload;
      const job = publicFundamentalReviewJob(record, { symbol });
      const result = publishedFundamentalReviewResult(record);
      if (!result) return res.status(409).json({ error: "No publishable FCS report is available from this attempt. Check the review outcome.", job });
      return res.json({ job, informationCutoff: record.informationCutoff || "", result });
    } catch {
      return res.status(502).json({ error: "The report could not be loaded. Check latest status and try again." });
    }
  });

  app.get("/api/bms/expectation-delivery/schema", (_req, res) => {
    return res.json({
      schemaVersion: EXPECTATION_DELIVERY_SCHEMA_VERSION,
      rules: EXPECTATION_DELIVERY_RULES,
      source: "alphasynth-deterministic-overlay",
    });
  });

  app.get("/api/bms/management-guidance/schema", (_req, res) => {
    return res.json({
      schemaVersion: MANAGEMENT_GUIDANCE_DELIVERY_SCHEMA_VERSION,
      rules: MANAGEMENT_GUIDANCE_DELIVERY_RULES,
      source: "alphasynth-deterministic-management-overlay",
    });
  });

  // Dedicated Management Delivery backfill. Unlike the full dossier route,
  // this uses Gemini grounding directly and therefore does not depend on the
  // Firecrawl credit balance. Admission remains strict: evidence must resolve
  // to a dated official company, NSE, BSE, or regulator source; Gemini proposes
  // records, while the deterministic normalizer and ledger remain authoritative.
  app.post("/api/bms/management-guidance/research", async (req, res) => {
    const expectedToken = process.env.DOSSIER_INTERNAL_TOKEN;
    if (!expectedToken) return res.status(503).json({ error: "Management-guidance research is not configured." });
    if (req.header("x-dossier-token") !== expectedToken) return res.status(401).json({ error: "Unauthorized." });

    const ticker = String(req.body?.ticker || "").trim().toUpperCase();
    const companyName = String(req.body?.company_name || ticker).trim();
    const sector = String(req.body?.sector || "Unclassified").trim();
    const cutoff = String(req.body?.information_cutoff || "").trim();
    const officialDomains = Array.isArray(req.body?.official_domains)
      ? req.body.official_domains.map((value: unknown) => String(value).trim().toLowerCase()).filter(Boolean)
      : [];
    if (!/^[A-Z0-9&.-]{1,24}$/.test(ticker) || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff)) {
      return res.status(400).json({ error: "A valid ticker and information cutoff are required." });
    }

    const stored = await managementGuidanceLedger.read(ticker);
    if (stored.status === "unavailable") {
      return res.status(503).json({ error: stored.reason || "The management-guidance ledger is unavailable." });
    }
    const priorHistory: ManagementGuidanceDeliveryInput = stored.history ?? {
      symbol: ticker, asOfDate: cutoff, statements: [], commentary: [], delivery: [],
    };
    const boundedPriorHistory: ManagementGuidanceDeliveryInput = {
      ...priorHistory,
      asOfDate: cutoff,
      statements: priorHistory.statements.filter(row => row.statedAt <= cutoff),
      commentary: priorHistory.commentary.filter(row => row.observedAt <= cutoff),
      delivery: priorHistory.delivery.filter(row => row.assessedAt <= cutoff),
    };
    const respond = (history: ManagementGuidanceDeliveryInput, extra: Record<string, unknown> = {}) => {
      const assessment = assessManagementGuidanceDelivery(history);
      return res.json({ managementGuidance: {
        status: assessment.score === null ? "insufficient_history" : "available",
        assessment,
        history,
        reason: assessment.reasons.join(" ") || null,
        evidenceRefs: [...new Set([
          ...assessment.currentCommentary.flatMap(row => row.evidenceRefs),
          ...assessment.deliveryRecord.flatMap(row => row.evidenceRefs),
        ])],
        currentCommitments: [],
        ...extra,
      } });
    };

    try {
      const ai = getGenAI();
      const model = process.env.DOSSIER_MODEL || "gemini-2.5-flash";
      const officialScope = ["nseindia.com", "nsearchives.nseindia.com", "bseindia.com", "sebi.gov.in", ...officialDomains]
        .map(domain => `site:${domain}`).join(" OR ");
      const commonResearchBoundary =
        `Company: ${companyName} (${ticker}); sector: ${sector}; cutoff: ${cutoff}. `
        + `Use only official company investor documents, company-hosted earnings-call transcripts, NSE/BSE filings, or regulator documents (${officialScope}). `
        + `Exclude analyst estimates, media articles, inferred expectations, generic ambitions and anything published after the cutoff. Give exact publication dates and direct official URLs. `;
      const researchPrompts = [
        commonResearchBoundary
          + `Find explicit measurable, time-bound management promises or targets made in earlier annual reports, investor presentations or earnings calls. `
          + `Capture the exact statement, metric, scope, target period and stated date. Find at least five candidates so three can survive verification.`,
        commonResearchBoundary
          + `Find later official results or management commentary that explicitly reports delivery, partial delivery, a miss, revision, postponement or withdrawal of earlier targets. `
          + `Connect each outcome to the same economic promise and state both the earlier and later source. Never infer a miss from silence.`,
        commonResearchBoundary
          + `Search official historical earnings-call transcripts, annual reports and exchange-filed investor presentations for paired guidance and subsequent outcomes. `
          + `Prioritise capacity, volume, project commissioning, order execution, cost reduction, leverage, cash flow, customer additions and other sector-relevant operating targets.`,
      ];
      const groundedResponses = await Promise.all(researchPrompts.map(prompt => ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 },
      })));
      const groundedText = groundedResponses.map(response => response.text || "").filter(Boolean).join("\n\n---\n\n");
      const groundedSources = groundedResponses.flatMap((response: any) =>
        response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
        .map((chunk: any) => ({
          title: String(chunk?.web?.title || "").trim(),
          url: String(chunk?.web?.uri || "").trim(),
        }))
        .filter((source: any) => source.title && /^https?:\/\//i.test(source.url))
        .filter((source: any, index: number, rows: any[]) => rows.findIndex(row => row.url === source.url) === index);

      const evidenceSchema = {
        type: "OBJECT", required: ["documents"], properties: {
          documents: { type: "ARRAY", items: { type: "OBJECT", required: ["sourceUrl", "sourceDate", "title", "evidenceText"], properties: {
            sourceUrl: { type: "STRING" }, sourceDate: { type: "STRING" }, title: { type: "STRING" }, evidenceText: { type: "STRING" },
          } } },
        },
      };
      const structured = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text:
          `Convert the grounded research into dated official evidence documents for a management-delivery ledger. `
          + `Each evidenceText must faithfully preserve explicit management commitments, later revisions, or explicit outcomes stated in that source. `
          + `Do not add facts. For sourceUrl copy the exact URL paired with the cited title in SOURCE INDEX; never put a title in sourceUrl. `
          + `Exclude analyst estimates, undated material, non-official sources, and vague aspirations. Return an empty documents array if evidence is inadequate.\n\n`
          + `SOURCE INDEX: ${JSON.stringify(groundedSources)}\n\nRESEARCH: ${groundedText}`
        }] }],
        config: { responseMimeType: "application/json", maxOutputTokens: 12288, responseSchema: evidenceSchema },
      });
      const parsed = JSON.parse(sanitizeJsonShell(structured.text || "{}"));
      const normalizeLabel = (value: unknown) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const evidenceDocuments: OfficialManagementEvidenceDocument[] = [];
      const diagnostics: any[] = [];
      const seen = new Set<string>();
      for (const candidate of (Array.isArray(parsed.documents) ? parsed.documents : []).slice(0, 12)) {
        const rawSourceUrl = String(candidate?.sourceUrl || "").trim();
        const markdownUrl = rawSourceUrl.match(/^\[[^\]]*\]\((https?:\/\/[^)]+)\)$/i)?.[1];
        const indexed = groundedSources.find((source: any) =>
          source.url === rawSourceUrl || normalizeLabel(source.title) === normalizeLabel(rawSourceUrl));
        const sourceUrl = markdownUrl || (/^https?:\/\//i.test(rawSourceUrl) ? rawSourceUrl : indexed?.url || "");
        const sourceDate = exactEvidenceDate(candidate?.sourceDate);
        const evidenceText = String(candidate?.evidenceText || "").trim();
        const title = String(candidate?.title || indexed?.title || "").trim() || null;
        let rejection: string | null = null;
        if (!sourceUrl) rejection = "missing_source_url";
        else if (!sourceDate) rejection = "missing_exact_source_date";
        else if (sourceDate > cutoff) rejection = "post_cutoff_evidence";
        else if (!evidenceText) rejection = "empty_evidence_text";
        else if (seen.has(`${sourceUrl}|${sourceDate}`)) rejection = "duplicate_document";
        if (rejection) {
          diagnostics.push({ sourceUrl: sourceUrl || rawSourceUrl, outcome: rejection });
          continue;
        }

        let verifiedUrl = sourceUrl;
        let verifiedDocumentText = "";
        try {
          const verification = await fetch(sourceUrl, {
            method: "GET", redirect: "follow", signal: AbortSignal.timeout(20_000),
            headers: { "user-agent": "AlphaSynth-Research/1.0" },
          });
          verifiedUrl = verification.url || sourceUrl;
          if (!verification.ok || !isOfficialDossierSource(verifiedUrl, officialDomains)) {
            throw new Error(`HTTP ${verification.status}`);
          }
          const maximumBytes = 20 * 1024 * 1024;
          const declaredBytes = Number(verification.headers.get("content-length") || 0);
          if (declaredBytes > maximumBytes) throw new Error("document_too_large");
          const contentType = String(verification.headers.get("content-type") || "").toLowerCase();
          const bytes = Buffer.from(await verification.arrayBuffer());
          if (!bytes.length || bytes.length > maximumBytes) throw new Error("invalid_document_size");
          verifiedDocumentText = contentType.includes("pdf") || /\.pdf(?:[?#]|$)/i.test(verifiedUrl)
            ? await extractPdfTextLocally(bytes, 40)
            : bytes.toString("utf8").replace(/<script[\s\S]*?<\/script>/gi, " ")
              .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
          verifiedDocumentText = verifiedDocumentText.replace(/\s+/g, " ").trim().slice(0, 60_000);
          if (verifiedDocumentText.length < 100) throw new Error("document_text_unavailable");
        } catch {
          const exactGroundedSource = groundedSources.some((source: any) => source.url === sourceUrl);
          if (!exactGroundedSource || !isOfficialDossierSource(sourceUrl, officialDomains)) {
            diagnostics.push({ sourceUrl, outcome: "official_url_not_verified" });
            continue;
          }
        }
        seen.add(`${sourceUrl}|${sourceDate}`);
        const sourceId = `mgmt-${String(evidenceDocuments.length + 1).padStart(2, "0")}`;
        evidenceDocuments.push({
          sourceId, url: verifiedUrl, publishedAt: sourceDate, title,
          text: verifiedDocumentText || evidenceText,
        });
        diagnostics.push({
          sourceId, sourceUrl: verifiedUrl,
          outcome: verifiedDocumentText ? "admitted_verified_document" : "admitted_grounded_official_fallback",
        });
      }

      if (!evidenceDocuments.length) {
        return respond(boundedPriorHistory, {
          storage: "available", extraction: "insufficient_official_management_evidence", diagnostics,
        });
      }
      const extractionRequest = { symbol: ticker, asOfDate: cutoff, evidenceDocuments, priorLedger: boundedPriorHistory };
      const geminiRequest = buildManagementGuidanceGeminiRequest(extractionRequest);
      const extraction = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ text: geminiRequest.prompt }] }],
        config: {
          systemInstruction: geminiRequest.systemInstruction,
          responseMimeType: geminiRequest.generationConfig.responseMimeType,
          responseJsonSchema: geminiRequest.generationConfig.responseJsonSchema,
          temperature: geminiRequest.generationConfig.temperature,
          maxOutputTokens: 12288,
        } as any,
      });
      const proposal = normalizeManagementGuidanceExtraction(
        extractionRequest,
        JSON.parse(sanitizeJsonShell(extraction.text || "{}")),
      );
      const accepted = proposal.statements.length + proposal.commentary.length + proposal.delivery.length;
      if (!accepted) {
        return respond(boundedPriorHistory, {
          storage: "available", extraction: "no_admissible_records", evidenceDocuments,
          rejected: proposal.rejected, diagnostics,
        });
      }
      const saved = await managementGuidanceLedger.merge(proposal.mergedLedger);
      if (saved.status === "unavailable") {
        return respond(boundedPriorHistory, {
          storage: "unavailable", storageReason: saved.reason, extraction: "admitted_but_not_persisted",
          admittedRecords: accepted, evidenceDocuments, rejected: proposal.rejected, diagnostics,
        });
      }
      return respond(saved.history, {
        storage: "saved", extraction: "gemini_grounded_official_management_evidence",
        admittedRecords: accepted, admittedDocuments: evidenceDocuments.length,
        evidenceDocuments, rejected: proposal.rejected, diagnostics,
      });
    } catch (error: any) {
      console.error(`[management-guidance/${ticker}]`, error?.message || error);
      return res.status(502).json({ error: "Grounded management-guidance research failed.", ticker });
    }
  });

  app.post("/api/bms/management-guidance/from-dossier", async (req, res) => {
    const expectedToken = process.env.DOSSIER_INTERNAL_TOKEN;
    if (expectedToken && req.header("x-dossier-token") !== expectedToken) return res.status(401).json({ error: "Unauthorized." });
    const dossier = req.body?.dossier;
    if (!isResearchDossier(dossier)) return res.status(400).json({ error: "A valid research dossier is required." });

    const currentCommitments = dossier.sections.managementCommitments
      .filter(claim => claim.status === "supported")
      .map(claim => ({ claimId: claim.claimId, text: claim.text, evidenceRefs: claim.sourceIds }));
    const respondWithHistory = (history: ManagementGuidanceDeliveryInput, extra: Record<string, unknown> = {}) => {
      const assessment = assessManagementGuidanceDelivery(history);
      return res.json({
        managementGuidance: {
          status: assessment.score === null ? "insufficient_history" : "available",
          assessment,
          history,
          reason: assessment.reasons.join(" ") || null,
          evidenceRefs: [...new Set([
            ...assessment.currentCommentary.flatMap(row => row.evidenceRefs),
            ...assessment.deliveryRecord.flatMap(row => row.evidenceRefs),
          ])],
          currentCommitments,
          ...extra,
        },
      });
    };

    const supplied = req.body?.managementGuidanceInput;
    if (supplied !== null && supplied !== undefined) {
      const errors = managementGuidanceLedgerInputErrors(supplied);
      if (errors.length) return res.status(400).json({ error: "Invalid management-guidance history.", details: errors });
      const input = supplied as ManagementGuidanceDeliveryInput;
      if (input.symbol.trim().toUpperCase() !== dossier.company.symbol.trim().toUpperCase()) {
        return res.status(400).json({ error: "Management-guidance history symbol does not match the dossier." });
      }
      try {
        const saved = await managementGuidanceLedger.merge(input);
        return respondWithHistory(saved.status === "saved" ? saved.history : input, {
          storage: saved.status,
          storageReason: saved.status === "unavailable" ? saved.reason : null,
          extraction: "caller_supplied",
        });
      } catch (error: any) {
        console.error("[bms] management-guidance assessment failed:", error?.message || error);
        return res.status(500).json({ error: "Management guidance and delivery could not be assessed." });
      }
    }

    const asOfDate = dossier.generatedAt.slice(0, 10);
    const stored = await managementGuidanceLedger.read(dossier.company.symbol);
    if (stored.status === "unavailable") {
      return res.json({ managementGuidance: {
        status: "unavailable",
        assessment: null,
        reason: stored.reason,
        evidenceRefs: [...new Set(currentCommitments.flatMap(claim => claim.evidenceRefs))],
        currentCommitments,
        storage: "unavailable",
      } });
    }
    const priorHistory: ManagementGuidanceDeliveryInput = stored.history ?? {
      symbol: dossier.company.symbol,
      asOfDate,
      statements: [], commentary: [], delivery: [],
    };
    const extractionRequest = buildManagementGuidanceExtractionRequestFromDossier(dossier, priorHistory);
    if (!extractionRequest.evidenceDocuments.length) {
      return respondWithHistory(priorHistory, {
        storage: "available",
        extraction: "insufficient_official_management_evidence",
      });
    }

    try {
      const geminiRequest = buildManagementGuidanceGeminiRequest(extractionRequest);
      const response = await getGenAI().models.generateContent({
        model: process.env.DOSSIER_MODEL || "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: geminiRequest.prompt }] }],
        config: {
          systemInstruction: geminiRequest.systemInstruction,
          responseMimeType: geminiRequest.generationConfig.responseMimeType,
          responseJsonSchema: geminiRequest.generationConfig.responseJsonSchema,
          temperature: geminiRequest.generationConfig.temperature,
          maxOutputTokens: 8192,
        } as any,
      });
      const modelOutput = JSON.parse(sanitizeJsonShell(response.text || "{}"));
      const proposal = normalizeManagementGuidanceExtraction(extractionRequest, modelOutput);
      const accepted = proposal.statements.length + proposal.commentary.length + proposal.delivery.length;
      if (!accepted) {
        return respondWithHistory(priorHistory, {
          storage: "available",
          extraction: "no_admissible_records",
          rejected: proposal.rejected,
        });
      }
      const saved = await managementGuidanceLedger.merge(proposal.mergedLedger);
      if (saved.status === "unavailable") {
        return respondWithHistory(priorHistory, {
          storage: "unavailable",
          storageReason: saved.reason,
          extraction: "admitted_but_not_persisted",
          rejected: proposal.rejected,
        });
      }
      return respondWithHistory(saved.history, {
        storage: "saved",
        extraction: "gemini_structured_official_evidence",
        admittedRecords: accepted,
        rejected: proposal.rejected,
      });
    } catch (error: any) {
      console.error("[bms] management-guidance extraction failed:", error?.message || error);
      return respondWithHistory(priorHistory, {
        storage: "available",
        extraction: "failed",
        extractionReason: error?.message || "Unknown extraction failure.",
      });
    }
  });

  app.post("/api/bms/expectation-delivery/assess", (req, res) => {
    const expectedToken = process.env.DOSSIER_INTERNAL_TOKEN;
    if (expectedToken && req.header("x-dossier-token") !== expectedToken) {
      return res.status(401).json({ error: "Unauthorized." });
    }
    const errors = expectationDeliveryInputErrors(req.body);
    if (errors.length) return res.status(400).json({ error: "Invalid expectations–delivery input.", details: errors });
    try {
      const assessment = assessExpectationDelivery(req.body as ExpectationDeliveryInput);
      return res.json({ assessment, source: "alphasynth-deterministic-overlay" });
    } catch (error: any) {
      console.error("[bms] expectation-delivery assessment failed:", error?.message || error);
      return res.status(500).json({ error: "The expectations–delivery assessment could not be calculated." });
    }
  });

  app.post("/api/bms/delivery-check", async (req, res) => {
    const dossier = req.body?.dossier;
    if (!isResearchDossier(dossier)) return res.status(400).json({ error: "A valid research dossier is required." });
    const lifecycle = String(req.body?.lifecycle || "").trim();
    if (!lifecycle) return res.status(400).json({ error: "A lifecycle classification is required." });
    const expectationFreezeDate = dossier.generatedAt.slice(0, 10);
    let financials = Array.isArray(req.body?.financials) ? req.body.financials : [];
    if (financials.length < 6) {
      try {
        const reconstructed = await parseScreenerQuarterlyHistory(dossier.company.symbol, expectationFreezeDate);
        financials = reconstructed?.rows || financials;
      } catch (financialError) {
        console.warn("[bms] public delivery-check reconstruction failed; retaining dossier-only assessment:",
          financialError instanceof Error ? financialError.message : financialError);
      }
    }
    const storedManagement = await managementGuidanceLedger.read(dossier.company.symbol);
    const managementAssessment = storedManagement.status === "available" && storedManagement.history
      ? assessManagementGuidanceDelivery(storedManagement.history)
      : null;
    const input = buildExpectationDeliveryInputFromDossier(dossier, {
      lifecycle,
      lifecycleFreezeDate: BMS_LIFECYCLE_FREEZE_DATE,
      expectationFreezeDate,
      sectorValuationPercentile: null,
      financials,
      managementGuidance: managementAssessment,
    });
    const assessment = assessExpectationDelivery(input);
    const qualification = lifecycleQualification(input, assessment, managementAssessment);
    return res.json({
      input,
      assessment,
      managementGuidance: {
        status: managementAssessment?.score === null ? "insufficient_history" : managementAssessment ? "available" : "unavailable",
        assessment: managementAssessment,
        reason: managementAssessment?.reasons.join(" ") || (storedManagement.status === "unavailable" ? storedManagement.reason : null),
        storage: storedManagement.status,
      },
      qualification: {
        ...qualification,
        asOf: expectationFreezeDate,
        lifecycleUnchanged: true,
      },
    });
  });

  app.post("/api/bms/expectation-delivery/from-dossier", async (req, res) => {
    const expectedToken = process.env.DOSSIER_INTERNAL_TOKEN;
    if (expectedToken && req.header("x-dossier-token") !== expectedToken) return res.status(401).json({ error: "Unauthorized." });
    const dossier = req.body?.dossier;
    if (!isResearchDossier(dossier)) return res.status(400).json({ error: "A valid research dossier is required." });
    const lifecycle = String(req.body?.lifecycle || "").trim();
    const lifecycleFreezeDate = String(req.body?.lifecycleFreezeDate || "");
    const expectationFreezeDate = String(req.body?.expectationFreezeDate || "");
    if (!lifecycle || !/^\d{4}-\d{2}-\d{2}$/.test(lifecycleFreezeDate) || !/^\d{4}-\d{2}-\d{2}$/.test(expectationFreezeDate)) {
      return res.status(400).json({ error: "Lifecycle and valid lifecycle/expectation freeze dates are required." });
    }
    const percentile = req.body?.sectorValuationPercentile;
    if (percentile !== null && percentile !== undefined
      && (typeof percentile !== "number" || percentile < 0 || percentile > 100)) {
      return res.status(400).json({ error: "sectorValuationPercentile must be null or between 0 and 100." });
    }
    let financials = Array.isArray(req.body?.financials) ? req.body.financials : [];
    if (financials.length < 6) {
      try {
        const reconstructed = await parseScreenerQuarterlyHistory(dossier.company.symbol, expectationFreezeDate);
        financials = reconstructed?.rows || financials;
      } catch (financialError) {
        console.warn("[bms] supplemental quarterly reconstruction failed; retaining dossier-only assessment:",
          financialError instanceof Error ? financialError.message : financialError);
      }
    }
    const managementAssessment = req.body?.managementGuidance?.assessment;
    const usableManagementAssessment = managementAssessment
      && typeof managementAssessment === "object"
      && managementAssessment.symbol === dossier.company.symbol
      && (typeof managementAssessment.score === "number" || managementAssessment.score === null)
      ? managementAssessment as ManagementGuidanceDeliveryAssessment
      : null;
    const input = buildExpectationDeliveryInputFromDossier(dossier, {
      lifecycle, lifecycleFreezeDate, expectationFreezeDate, sectorValuationPercentile: percentile ?? null,
      financials, managementGuidance: usableManagementAssessment,
    });
    const assessment = assessExpectationDelivery(input);
    const qualification = lifecycleQualification(input, assessment, usableManagementAssessment);
    return res.json({
      input,
      assessment,
      managementGuidance: req.body?.managementGuidance ?? { status: "unavailable", assessment: null },
      qualification: {
        ...qualification,
        asOf: expectationFreezeDate,
        lifecycleUnchanged: true,
      },
    });
  });

  app.get("/api/bms/factor-analysis/:symbol", async (req, res) => {
    const symbol = String(req.params.symbol || "").trim().toUpperCase();
    if (!symbol || !/^[A-Z0-9&.-]{1,24}$/.test(symbol)) {
      return res.status(400).json({ error: "A valid ticker is required." });
    }
    const bmsBaseUrl = process.env.BMS_API_URL || "http://127.0.0.1:8000";
    try {
      const response = await fetch(`${bmsBaseUrl}/bms/research-context/${encodeURIComponent(symbol)}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`BMS research context returned HTTP ${response.status}`);
      const context: any = await response.json();
      if (context?.found === false) return res.status(404).json({ error: "BMS factor record was not found." });
      const factorAnalysis = context?.factor_analysis
        ? normalizeBmsFactorAnalysis({
            ...context?.factor_scores,
            period: context?.period,
            factor_analysis: context.factor_analysis,
          })
        : factorAnalysisFromResearchContext(context);
      return res.json({
        symbol,
        factor_analysis: factorAnalysis,
        publication_eligibility: assessBmsPublicationEligibility(factorAnalysis),
        bms_signal: context?.bms_signal ?? null,
        source: "business-momentum-engine",
      });
    } catch (error: any) {
      console.error("[bms] factor analysis unavailable:", error?.message || error);
      return res.status(503).json({ error: "BMS factor analysis is temporarily unavailable." });
    }
  });
    // ── BMS focused research via n8n Research Agent ─────────────────────────
  //
  // Completed signal investigations are cached by:
  // ticker + reporting period + deterministic BMS score.
  //
  // This means repeated views are effectively instant, while a new quarter
  // or changed BMS automatically generates a fresh investigation.
  const bmsResearchCache = new Map<
    string,
    { research: string; timestamp: number }
  >();

  const BMS_RESEARCH_CACHE_TTL_MS =
    7 * 24 * 60 * 60 * 1000; // 7 days

  app.post("/api/bms/research", async (req, res) => {
    try {
      const { ticker, period, bms } = req.body || {};

      if (!ticker || typeof ticker !== "string") {
        return res.status(400).json({
          error: "Ticker is required",
        });
      }

      const cleanTicker = ticker.trim().toUpperCase();

      const cacheKey = [
        cleanTicker,
        String(period || "unknown"),
        typeof bms === "number" ? bms.toFixed(4) : "unknown",
      ].join("|");

      const cached = bmsResearchCache.get(cacheKey);

      if (
        cached &&
        Date.now() - cached.timestamp < BMS_RESEARCH_CACHE_TTL_MS
      ) {
        console.log(`[CACHE] BMS RESEARCH HIT — ${cacheKey}`);

        return res.json({
          ticker: cleanTicker,
          research: cached.research,
          source: "bms-research-cache",
          cached: true,
        });
      }

      console.log(`[CACHE] BMS RESEARCH MISS — ${cacheKey}`);

      const n8nWebhookUrl =
        process.env.BMS_RESEARCH_WEBHOOK_URL ||
        "http://localhost:5678/webhook/bms-research";

      const response = await fetch(n8nWebhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ticker: cleanTicker,
        }),
        signal: AbortSignal.timeout(120000),
      });

      if (!response.ok) {
        throw new Error(
          `BMS Research Agent returned HTTP ${response.status}`
        );
      }

      const research = await response.text();

      bmsResearchCache.set(cacheKey, {
        research,
        timestamp: Date.now(),
      });

      console.log(`[CACHE] BMS RESEARCH WRITTEN — ${cacheKey}`);

      return res.json({
        ticker: cleanTicker,
        research,
        source: "bms-research-agent",
        cached: false,
      });
    } catch (error: any) {
      console.error(
        "[bms] research agent unavailable:",
        error?.message || error
      );

      return res.status(503).json({
        error: "BMS Research Agent is temporarily unavailable.",
      });
    }
  });


  // ── BMS lifecycle explanation ─────────────────────────────────────────────
  // Gemini explains the deterministic BMS signal. It does NOT calculate,
  // override, upgrade, or downgrade the lifecycle classification.
  const bmsExplanationCache = new Map<string, any>();

  app.post("/api/bms/explain", async (req, res) => {
    try {
      const {
        symbol,
        period,
        bms,
        previous_bms,
        previous2_bms,
        bms_change,
        lifecycle_stage,
        lifecycle_qualification,
        fading_warning,
        evidence_count,
        earnings,
        economics,
        execution,
        balance_sheet,
        management_delivery,
      } = req.body || {};

      if (!symbol || !period || typeof bms !== "number" || !lifecycle_stage) {
        return res.status(400).json({
          error: "Missing required BMS explanation fields",
        });
      }

      const cacheKey = [
        String(symbol).toUpperCase(),
        period,
        Number(bms).toFixed(4),
        lifecycle_stage,
        lifecycle_qualification || "",
        fading_warning ? "fading" : "",
      ].join("|");

      const cached = bmsExplanationCache.get(cacheKey);
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      const ai = getGenAI();

      const result = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{
          role: "user",
          parts: [{
            text: `You are writing a very short investor-facing explanation for AlphaSynth Business Momentum.

IMPORTANT:
The lifecycle classification below has ALREADY been calculated by a deterministic engine.
You must explain it. You must NOT change it, upgrade it, downgrade it, contradict it without evidence, or invent new financial facts.

Company: ${String(symbol).toUpperCase()}
Period: ${period}
Lifecycle stage: ${lifecycle_stage}
Qualification: ${lifecycle_qualification || "None"}
Fading warning: ${Boolean(fading_warning)}

Current BMS: ${bms}
Previous BMS: ${previous_bms ?? "Unavailable"}
Two periods ago BMS: ${previous2_bms ?? "Unavailable"}
Change in BMS since the last reported result: ${bms_change ?? "Unavailable"}

Important interpretation:
- The CURRENT BMS is based on same-quarter-prior-year fundamentals.
- Example: Q3 FY26 BMS reflects Q3 FY26 fundamentals compared with Q3 FY25.
- The BMS change above compares the current BMS score with the BMS score from the immediately preceding reported result.
- Do NOT describe this BMS change as financial QoQ growth.

Evidence count: ${evidence_count ?? 0}

Underlying BMS factors:
- Earnings: ${earnings ?? 0}
- Economics: ${economics ?? 0}
- Execution: ${execution ?? 0}
- Balance sheet: ${balance_sheet ?? 0}
- Management delivery: ${management_delivery ?? 0}

Write in natural, concise investor language.

Rules:
1. Maximum 3 short sentences. Prefer 2 sentences when possible.
2. Lead immediately with the important business-momentum change. Do not begin with the company name, "AlphaSynth", "BMS", the score, the period, or phrases such as "has changed meaningfully".
3. Explain the dominant driver or drivers of the change using only the supplied factors.
4. End with the single most important question the next result should answer.
5. If evidence_count is 1 or 2, make clear in natural investor language that confirmation is still limited.
6. Do NOT repeat the numerical BMS score, quarter-on-quarter BMS change, lifecycle stage, lifecycle qualification, evidence count, or other information already displayed elsewhere in the interface unless absolutely necessary to explain the change.
6. If fading_warning is true, focus on deterioration/reassessment.
7. Do NOT say buy, sell, hold, accumulate, enter, exit, target, upside, downside, recommendation, attractive opportunity, or investment advice.
8. Do NOT use generic AI phrases such as "robust fundamentals", "strong fundamentals", "demonstrates resilience", "solid performance", "noteworthy trajectory", or "promising outlook".
9. Do not invent revenue, profit, margins, orders, management commentary, valuations, or news not supplied above.
10. Interpret the BMS trajectory precisely:
- ACCELERATING means the latest period shows a meaningful fresh increase in momentum.
- PERSISTENT means an earlier improvement has largely held into the latest period; do NOT describe this as fresh acceleration.
- If the largest BMS increase occurred in an earlier period and the latest change is small, explicitly distinguish the earlier inflection from the latest persistence.
11. Evidence count represents breadth of supporting observations. If evidence has broadened across periods, this can support the interpretation that the signal is becoming better confirmed.
12. A factor value of 0 means there is no scored contribution from that factor. Do NOT describe a zero factor as weakness, deterioration, a concern, an absence that requires investigation, or evidence against the thesis.
13. Discuss the strongest materially positive or negative supplied factors only. Do not manufacture meaning from neutral values.
14. For BUILDING + PERSISTENT, focus on whether an earlier improvement is holding and becoming better confirmed.
15. For EMERGING + ACCELERATING, focus on the new inflection while making clear when confirmation is still limited.
16. For a fading warning, identify the deterioration relative to the previous BMS and frame the next step as understanding whether that deterioration is temporary or fundamental.
17. Never expose internal implementation language to the user. Do not mention boolean values such as "true" or "false", internal field names, or the OUTSIDE lifecycle classification.
18. When fading_warning is true, describe it naturally as "fading momentum", "a fading warning", or "a momentum reversal warning". Explain what deteriorated and whether the change needs to be tested as temporary or more durable.
19. Do not merely repeat the lifecycle label. Explain the business-momentum pattern that caused it.
20. Prefer natural phrases such as "the next result should help show whether..." or "the key question is whether..." instead of formal phrases such as "further investigation is warranted".
21. Tone: concise, sharp and natural, like an experienced investor pointing out the important change to another investor. Avoid sounding like a model explaining its own classification.

Return plain text only.
Do not return JSON.
Do not use markdown, code fences, headings, bullet points, or labels.
Return only the final 2-3 sentence explanation.`
          }]
        }],
        config: {
          maxOutputTokens: 1500,
          thinkingConfig: {
            thinkingBudget: 0,
          },
        },
      });

      const explanation = String(result.text || "").trim();

      if (!explanation) {
        throw new Error("Gemini returned an empty BMS explanation");
      }

      const payload = {
        symbol: String(symbol).toUpperCase(),
        period,
        explanation,
        source: "gemini-bms-explainer",
      };

      bmsExplanationCache.set(cacheKey, payload);

      return res.json({ ...payload, cached: false });
    } catch (error: any) {
      console.error("[bms] explanation failed:", error?.message || error);

      return res.status(500).json({
        error: "Unable to generate Business Momentum explanation",
      });
    }
  });

  // ── Stock of the day (landing-page spotlight) ─────────────────────────────────
  // One grounded pick with a 2–3 sentence "why interesting today" blurb. Cached per
  // IST market day; falls back to the last good pick if a build fails.
  let spotlightBuildLock: Promise<any> | null = null;
  const buildSpotlight = (dayKey: string): Promise<any> => {
    if (spotlightBuildLock) return spotlightBuildLock;
    spotlightBuildLock = (async () => {
      const cacheKey = `SPOTLIGHT_${dayKey}`;
      const ai = getGenAI();
      const todayStr = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
      const searchResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text:
`Pick ONE interesting NSE-listed Indian MIDCAP stock (market cap roughly ₹5,000–40,000 cr) for a retail investor to look at today, ${todayStr}. Choose a company with a GENUINE recent catalyst — quarterly results, a big order win, sector tailwind, notable price momentum, or a striking valuation. Give the company name, the exact NSE ticker, and a 2–3 sentence explanation of why it is interesting RIGHT NOW. Use only real facts from grounded search; avoid hype and give no price target.` }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 2048 },
      });
      const rawText = searchResult.text || "";
      const structResult = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text:
`Convert to JSON: { name, ticker (NSE symbol, no exchange suffix), reason (the 2–3 sentence explanation) }. Use only facts stated below.

${rawText}` }] }],
        config: {
          responseMimeType: "application/json", maxOutputTokens: 1024,
          responseSchema: { type: "OBJECT", properties: { name: { type: "STRING" }, ticker: { type: "STRING" }, reason: { type: "STRING" } }, required: ["ticker", "reason"] },
        },
      });
      const parsed = JSON.parse(sanitizeGroundingJson(structResult.text || "{}"));
      const ticker = resolveNseSymbol(parsed);
      const verified = NSE_SYMBOLS.has(ticker);
      const name = (verified ? NSE_NAME.get(ticker) : null) || parsed.name || ticker;
      const reason = typeof parsed.reason === "string" ? parsed.reason.trim() : null;
      const payload = { asOf: dayKey, ticker, name, reason, verified };
      if (verified && reason) {
        reportCache.set(cacheKey, { data: payload, timestamp: Date.now() });
        reportCache.set("SPOTLIGHT_LAST", { data: payload, timestamp: Date.now() });
        return { ...payload, stale: false };
      }
      const last = reportCache.get("SPOTLIGHT_LAST");
      if (last) return { ...last.data, stale: true };
      return { ...payload, stale: false };
    })().finally(() => { spotlightBuildLock = null; });
    return spotlightBuildLock;
  };

  app.get("/api/watchlist/spotlight", async (req, res) => {
    const dayKey = marketDayKey();
    const cacheKey = `SPOTLIGHT_${dayKey}`;
    try {
      if (req.query.fresh === "1") return res.json({ ...(await buildSpotlight(dayKey)), refreshing: false });
      const today = reportCache.get(cacheKey);
      if (today && (Date.now() - today.timestamp) < 26 * 60 * 60 * 1000) return res.json({ ...today.data, stale: false, refreshing: false });
      const last = reportCache.get("SPOTLIGHT_LAST");
      if (last) return res.json({ ...last.data, stale: true, refreshing: true });
      if (SPOTLIGHT_SEED && SPOTLIGHT_SEED.ticker) return res.json({ asOf: dayKey, ...SPOTLIGHT_SEED, verified: true, stale: true, refreshing: true });
      return res.json({ ...(await buildSpotlight(dayKey)), refreshing: false });
    } catch (error: any) {
      console.error(`[spotlight] Error:`, error?.message || error);
      const last = reportCache.get("SPOTLIGHT_LAST");
      if (last) return res.json({ ...last.data, stale: true, refreshing: false });
      res.json({ asOf: dayKey, ...(SPOTLIGHT_SEED || {}), stale: true, refreshing: false });
    }
  });

  app.post("/api/pipeline/earnings-intelligence", async (req, res) => {
    const { ticker, context } = req.body;
    if (!ticker) return res.status(400).json({ error: "Ticker required" });

    const ai = getGenAI();
    const scraper = getFirecrawl();
    const cleanTicker = ticker.toUpperCase().replace(".NS", "").replace(".BO", "").trim();
    const sqTicker = searchQueryTicker(cleanTicker);

    const validation = validateTicker(cleanTicker);
    if (!validation.isValid) {
      return res.status(422).json({
        error: "TICKER_NOT_FOUND",
        message: `'${cleanTicker}' does not appear to be a valid NSE/BSE ticker. Valid examples: RELIANCE, TCS, HDFCBANK, INFY, TATAMOTORS.`
      });
    }

    console.log(`[EARNINGS-INTEL] Starting unified analysis for: ${cleanTicker}`);
    const todayStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

    try {
      // Scrape concall transcript + financials page
      let transcriptContext = context || "";
      let sourceUrl = "";
      let transcriptSourceUrl = "";
      let transcriptStatus: "provided_context" | "direct_source" | "search_grounded" | "unavailable" = transcriptContext
        ? "provided_context"
        : "unavailable";

      if (!transcriptContext && scraper) {
        try {
          const searchQuery = `${sqTicker} India quarterly earnings concall transcript results management commentary analyst questions`;
          const searchRes: any = await scraper.search(searchQuery, { limit: 2 });
          const topUrl = searchRes?.web?.[0]?.url || searchRes?.news?.[0]?.url;
          if (topUrl) {
            const scrapeResult = await scraper.scrape(topUrl, { formats: ['markdown'], onlyMainContent: true });
            const raw = scrapeResult?.markdown || "";
            if (isScrapedContentUsable(raw)) {
              sourceUrl = topUrl;
              transcriptContext = raw.substring(0, 8000);
              transcriptSourceUrl = topUrl;
              transcriptStatus = "direct_source";
              console.log(`[EARNINGS-INTEL] Scraped ${transcriptContext.length} chars from ${topUrl}`);
            }
          }
        } catch (scrapeErr: any) {
          console.warn(`[EARNINGS-INTEL] Scrape failed: ${scrapeErr.message}`);
        }
      }

      const preamble = buildAnalystPreamble(cleanTicker);

      // Stage 1: Search grounding — gathers both quantitative results AND transcript narrative
      const stage1Prompt = `${preamble}

CRITICAL: Each section covers DISTINCT information. Do not repeat the same data point, quote, or fact in multiple sections. If a number appears in Section 1, do not restate it in Sections 2-5 unless directly necessary for comparison. If a management quote appears in Section 2, do not repeat it in Section 4.

You are generating a unified Earnings Intelligence report for ${cleanTicker} (search as "${sqTicker}") listed on NSE India as of ${todayStr}.

Search for ALL of the following — you will need them to fill EACH section distinctly:
1. QUANTITATIVE: Latest quarterly revenue, net profit, EBITDA, margins, EPS (₹ Crore), YoY and QoQ growth rates, P/E, ROCE, Debt/Equity.
2. PROMISES: What specific commitments management made in the PREVIOUS quarter's concall vs what was delivered this quarter.
3. GUIDANCE: CEO/CFO forward-looking statements — revenue targets, margin guidance, capex plans, expansion for next 1-4 quarters.
4. CONCERNS: Analyst Q&A — evasive answers, contradictions, sudden tone changes, topics avoided.
5. RELIABILITY: Pattern of management delivering on past promises.

${transcriptContext ? `Transcript/Context (use as primary source for narrative sections):\n---\n${transcriptContext.substring(0, 4000)}\n---` : "No direct transcript available — rely on search grounding for all sections."}`;

      const stage1Res = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: stage1Prompt }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 }
      });

      const groundedData = stage1Res.text || "";
      console.log(`[EARNINGS-INTEL] Stage 1 grounding: ${groundedData.length} chars`);

      // Stage 2: Structured JSON — each field covers one distinct section
      const stage2Prompt = `Using the research data below for ${cleanTicker}, produce a structured Earnings Intelligence JSON report with FIVE completely distinct sections. Apply this rule strictly: do not repeat the same fact, number, or quote across sections.

Research Data:
---
${groundedData.substring(0, 6000)}
---

Produce JSON with these exact fields:

currentQuarter: The quarter this report covers (e.g. "Q3FY25")
previousQuarter: The quarter whose promises are evaluated (e.g. "Q2FY25")

transcriptEvidence: TRANSCRIPT DIAGNOSTIC — Write 2-4 concise markdown bullets containing only identifiable management commentary or analyst Q&A from the latest concall/transcript evidence in the Research Data. State the speaker or topic and the substantive point. Do not insert financial-table values merely to fill this field. If no identifiable transcript or concall material exists, write exactly: "No identifiable transcript commentary was available in the retrieved evidence."

earningsSnapshot: SECTION 1 — QUANTITATIVE ONLY. Write a concise markdown report covering: Revenue (₹ Crore), Net Profit, EBITDA, margins (%), EPS, YoY growth, QoQ growth, P/E, ROCE, Debt/Equity. Include a markdown table of key metrics. No management quotes. No forward guidance. Pure numbers.

managementPromises: SECTION 2 — NARRATIVE ONLY. Array of 4-6 specific commitments management made in the PREVIOUS quarter. For each: the exact promise (in management's own words if possible), whether it was KEPT/MISSED/PENDING, and the actual result in one sentence. Do not repeat the raw numbers already in earningsSnapshot unless directly verifying a specific promise.

guidanceOutlook: SECTION 3 — FORWARD LOOKING ONLY. Markdown paragraphs covering: revenue targets, margin guidance, capex plans, expansion projects, demand outlook for next 1-4 quarters. Use management's specific forward-looking quotes. This must be distinct from historical numbers in Section 1 and promise-tracking in Section 2.

redFlagsAndSentiment: SECTION 4 — CONCERNS ONLY. Markdown covering: analyst Q&A concerns not addressed in other sections, contradictions between guidance and results, evasive answers, sudden tone changes, avoided topics, overall analyst sentiment. Do NOT repeat content from Sections 1-3 — only flag new concerns.

reliabilityScore: SECTION 5 — Integer 1-10 only. No text here.
reliabilityJustification: SECTION 5 — Exactly 2-3 sentences synthesising how well Section 1's actual numbers align with Section 2's promises and Section 3's guidance credibility. Do not re-explain the underlying data — synthesise only.`;

      const earningsIntelSchema = {
        type: "OBJECT",
        properties: {
          currentQuarter: { type: "STRING" },
          previousQuarter: { type: "STRING" },
          transcriptEvidence: { type: "STRING" },
          earningsSnapshot: { type: "STRING" },
          managementPromises: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                promise: { type: "STRING" },
                status: { type: "STRING" },
                actualResult: { type: "STRING" }
              },
              required: ["promise", "status", "actualResult"]
            }
          },
          guidanceOutlook: { type: "STRING" },
          redFlagsAndSentiment: { type: "STRING" },
          reliabilityScore: { type: "NUMBER" },
          reliabilityJustification: { type: "STRING" }
        },
        required: ["currentQuarter", "previousQuarter", "transcriptEvidence", "earningsSnapshot", "managementPromises", "guidanceOutlook", "redFlagsAndSentiment", "reliabilityScore", "reliabilityJustification"]
      };

      const stage2Res = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: stage2Prompt }] }],
        config: { responseMimeType: "application/json", maxOutputTokens: 32768, responseSchema: earningsIntelSchema }
      });

      // Use sanitizeJsonShell (not sanitizeGroundingJson) so ₹ and % inside
      // markdown string fields like earningsSnapshot are preserved verbatim.
      const rawJson = sanitizeJsonShell(stage2Res.text || "");
      let parsed: any;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        throw new Error("Failed to parse structured earnings intelligence response");
      }

      // Normalise reliabilityScore
      if (parsed.reliabilityScore !== undefined) {
        parsed.reliabilityScore = Math.round(Math.min(10, Math.max(1, Number(parsed.reliabilityScore))));
      }

      // Validate minimum content
      if (!parsed.earningsSnapshot || parsed.earningsSnapshot.length < 100) {
        parsed.earningsSnapshot = `## Earnings Snapshot: ${cleanTicker}\n\nQuantitative data unavailable — please retry with an active connection for live grounding.`;
      }

      const noTranscriptEvidence = "No identifiable transcript commentary was available in the retrieved evidence.";
      if (!parsed.transcriptEvidence || parsed.transcriptEvidence.trim().length < 20) {
        parsed.transcriptEvidence = noTranscriptEvidence;
      }
      if (transcriptStatus === "unavailable" && parsed.transcriptEvidence !== noTranscriptEvidence) {
        transcriptStatus = "search_grounded";
      }

      // Fix tables collapsed onto one line (|| pattern → newline between rows)
      parsed.earningsSnapshot = repairMarkdownTables(parsed.earningsSnapshot);
      if (parsed.guidanceOutlook) parsed.guidanceOutlook = repairMarkdownTables(parsed.guidanceOutlook);
      if (parsed.redFlagsAndSentiment) parsed.redFlagsAndSentiment = repairMarkdownTables(parsed.redFlagsAndSentiment);

      console.log(`[EARNINGS-INTEL] Complete for ${cleanTicker} | Q: ${parsed.currentQuarter} | Score: ${parsed.reliabilityScore} | Snapshot: ${parsed.earningsSnapshot?.length} chars`);
      return res.json({
        ...parsed,
        ticker: cleanTicker,
        sourceUrl,
        transcriptStatus,
        transcriptSourceUrl,
      });

    } catch (error: any) {
      console.error(`[EARNINGS-INTEL] Error for ${cleanTicker}:`, error.message);
      return res.status(500).json({
        error: "Analysis failed",
        message: `Unable to generate Earnings Intelligence for ${cleanTicker}. Please retry.`
      });
    }
  });

  app.get("/api/pipeline/fii-dii", async (req, res) => {
    const ai = getGenAI();
    const scraper = getFirecrawl();
    const todayStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    console.log(`[FII-DII] Fetching institutional flow data for ${todayStr}`);

    let groundedText = "";
    let sourceUrl = "";

    // Stage 1: Try Firecrawl scrape of NSE FII/DII page
    if (scraper) {
      try {
        const nseUrl = "https://www.nseindia.com/market-data/fii-dii-activity";
        sourceUrl = nseUrl;
        const scrapeResult = await scraper.scrape(nseUrl, { formats: ['markdown'], onlyMainContent: true });
        const raw = scrapeResult?.markdown || "";
        if (isScrapedContentUsable(raw)) {
          groundedText = raw.substring(0, 6000);
          console.log(`[FII-DII] NSE scrape succeeded: ${groundedText.length} chars`);
        } else {
          console.log(`[FII-DII] NSE scrape returned unusable content — falling back to search grounding`);
          groundedText = "";
        }
      } catch (scrapeErr: any) {
        console.warn(`[FII-DII] Firecrawl scrape failed: ${scrapeErr.message}`);
      }
    }

    // Stage 2: Gemini search grounding fallback if scrape failed or returned no usable data
    if (!groundedText) {
      try {
        const searchPrompt = `Search for the latest FII (Foreign Institutional Investor) and DII (Domestic Institutional Investor) net buy/sell activity in Indian equity markets for the most recent trading day as of ${todayStr}.

You MUST provide all four of the following:
1. TODAY'S FII NET FLOW: exact figure in crores INR (positive = net buying, negative = net selling)
2. TODAY'S DII NET FLOW: exact figure in crores INR
3. LAST 10 TRADING DAYS: FII net and DII net flows with exact dates (DD-Mon format)
4. SECTOR-WISE FII BREAKDOWN: net FII flow in crores for at least 5 major sectors — Banking, IT/Technology, Pharma, Auto, FMCG, Energy/Oil & Gas, Metals. If exact sector data is not available, provide your best estimate based on sector index movements and institutional activity signals that day, and clearly label each figure as "est."

Sources: NSE India (nseindia.com), SEBI, Moneycontrol, Economic Times Markets.`;
        const searchRes = await ai.models.generateContent({
          model: "gemini-2.5-flash",
          contents: [{ role: 'user', parts: [{ text: searchPrompt }] }],
          config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 }
        });
        groundedText = searchRes.text || "";
        sourceUrl = "Gemini search grounding";
        console.log(`[FII-DII] Search grounding: ${groundedText.length} chars`);
      } catch (searchErr: any) {
        console.warn(`[FII-DII] Search grounding failed: ${searchErr.message}`);
      }
    }

    if (!groundedText || groundedText.length < 100) {
      console.warn(`[FII-DII] No usable data from any source`);
      return res.json({
        dataAvailable: false,
        date: todayStr,
        fiiNet: null,
        diiNet: null,
        last10Days: [],
        sectorFlows: [],
        aiInterpretation: "Institutional flow data is currently unavailable. Please check back after market hours for the latest figures.",
        lastUpdated: new Date().toISOString()
      });
    }

    // Stage 3: Structure into JSON
    try {
      const structPrompt = `Using the FII/DII data below, extract and structure it into clean JSON for the Indian equity market on ${todayStr}.

Data:
---
${groundedText.substring(0, 5000)}
---

Rules:
- fiiNet: today's FII net flow as a plain number in crores INR. Positive = net buying, Negative = net selling. Use null if genuinely unavailable.
- diiNet: today's DII net flow as a plain number in crores INR. Positive = net buying, Negative = net selling. Use null if genuinely unavailable.
- last10Days: array of up to 10 recent trading day objects with date (DD-Mon format), fiiNet (number or null), diiNet (number or null). Most recent first.
- sectorFlows: array of 5-7 sector objects. REQUIRED — always populate this. For each: sector name (string), fiiNet (number in crores — positive=buying, negative=selling, or null if completely unknown). Include at minimum: Banking, IT, Pharma, Auto, FMCG. If exact numbers aren't in the source data, use reasonable estimates from sector index movements and mark the sector name with " (est)" suffix.
- aiInterpretation: 2-3 sentences of plain English interpretation of what today's FII/DII activity means for Indian markets — no jargon, no numbers that aren't also in the data fields.
- dataAvailable: true if we have at least today's fiiNet or diiNet, false otherwise.
- date: the date of the most recent data (DD-Mon-YYYY or similar format).

For fiiNet and diiNet at the top level: use null only if genuinely unavailable. For sectorFlows: always provide at least 5 entries even if some values are estimates.`;

      const structRes = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: structPrompt }] }],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 8192,
          responseSchema: {
            type: "OBJECT",
            properties: {
              date: { type: "STRING" },
              fiiNet: { type: "NUMBER" },
              diiNet: { type: "NUMBER" },
              last10Days: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    date: { type: "STRING" },
                    fiiNet: { type: "NUMBER" },
                    diiNet: { type: "NUMBER" }
                  },
                  required: ["date"]
                }
              },
              sectorFlows: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    sector: { type: "STRING" },
                    fiiNet: { type: "NUMBER" }
                  },
                  required: ["sector"]
                }
              },
              aiInterpretation: { type: "STRING" },
              dataAvailable: { type: "BOOLEAN" }
            },
            required: ["date", "aiInterpretation", "dataAvailable", "last10Days", "sectorFlows"]
          }
        }
      });

      const rawJson = sanitizeGroundingJson(structRes.text || "");
      const parsed = JSON.parse(rawJson);

      // Validate aiInterpretation isn't nav content
      if (!parsed.aiInterpretation || parsed.aiInterpretation.length < 20 || looksLikeNavMenu(parsed.aiInterpretation)) {
        parsed.aiInterpretation = "Institutional flow interpretation is currently unavailable. Raw flow figures are shown above.";
      }

      // Normalise numbers — Gemini sometimes returns strings
      const toNum = (v: any) => {
        if (v === null || v === undefined) return null;
        const n = typeof v === 'string' ? parseFloat(v.replace(/[^0-9.-]/g, '')) : Number(v);
        return isNaN(n) ? null : n;
      };
      parsed.fiiNet = toNum(parsed.fiiNet);
      parsed.diiNet = toNum(parsed.diiNet);
      if (Array.isArray(parsed.last10Days)) {
        parsed.last10Days = parsed.last10Days.map((d: any) => ({
          date: d.date || '',
          fiiNet: toNum(d.fiiNet),
          diiNet: toNum(d.diiNet)
        }));
      }
      if (Array.isArray(parsed.sectorFlows)) {
        parsed.sectorFlows = parsed.sectorFlows.map((s: any) => ({
          sector: s.sector || '',
          fiiNet: toNum(s.fiiNet)
        }));
      }

      const hasData = parsed.fiiNet !== null || parsed.diiNet !== null || (parsed.last10Days && parsed.last10Days.length > 0);
      parsed.dataAvailable = hasData;
      parsed.lastUpdated = new Date().toISOString();
      parsed.sourceUrl = sourceUrl;

      console.log(`[FII-DII] Complete | FII: ${parsed.fiiNet} | DII: ${parsed.diiNet} | Days: ${parsed.last10Days?.length} | Sectors: ${parsed.sectorFlows?.length}`);
      return res.json(parsed);

    } catch (structErr: any) {
      console.error(`[FII-DII] Structuring failed: ${structErr.message}`);
      return res.json({
        dataAvailable: false,
        date: todayStr,
        fiiNet: null,
        diiNet: null,
        last10Days: [],
        sectorFlows: [],
        aiInterpretation: "Institutional flow data could not be parsed. Please retry.",
        lastUpdated: new Date().toISOString()
      });
    }
  });

  app.post("/api/email/briefing", async (req, res) => {
    const { email, reportContent } = req.body;
    const mailer = getResend();
    if (!mailer) return res.status(500).json({ error: "Resend offline" });
    try {
      await mailer.emails.send({
        from: 'Equity AI <onboarding@resend.dev>',
        to: email,
        subject: 'Your Morning Equity Briefing',
        html: `<h1>Market Intelligence Update</h1><p>${reportContent}</p>`
      });
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: "Email failure" });
    }
  });

  app.post("/api/portfolio/analyze", async (req, res) => {
    const { holdings } = req.body;
    if (!holdings) return res.status(500).json({ error: "Audit infrastructure missing" });
    const ai = getGenAI();
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: 'user', parts: [{ text: `Audit portfolio structure: ${JSON.stringify(holdings)}` }] }],
        config: { tools: [{ googleSearch: {} }], maxOutputTokens: 8192 }
      });
      res.json({ audit: response.text || "" });
    } catch (error: any) {
      res.status(500).json({ error: "Audit failed" });
    }
  });

    // Root is handled by the React app so Business Momentum is the primary landing experience.

  // Landing page assets — served individually from project root
  app.get('/sample-report.png', (req, res) => {
    res.sendFile(path.join(process.cwd(), 'sample-report.png'));
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }

  app.listen(Number(PORT), "0.0.0.0", () => {
    console.log("🚀 Equity AI backend running on port " + PORT);
  });
}

startServer();
