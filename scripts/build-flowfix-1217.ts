// 17 Dec 2026 (owner "Yes, correct them"): September evidence for eight companies whose Execution compared a period flow or rate with the
// quarter or year before it. Year-ago figures printed in the same quarter's company documents replace it; where none is printed the row is
// left out. Originals stay in their stages; build-fcs-research-batch.ts reads this set first. SIGMAADV has no year-ago margin: excluded there.
import fs from "node:fs";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { mergedPayload, normalisePayload, provisionalScore } from "./fcs-lifecycle-score.ts";
// @ts-ignore authoritative scorer
import { scoreFundamentalChangeReview as score } from "../../alphasynth-bms-v2/src/fcs-review-scorer.mjs";
const OUT = "output/fcs-flowfix-1217/x0";
const NOTE = "17 Dec 2026: comparison over the wrong span corrected (scripts/build-flowfix-1217.ts)";
type New = { metric: string; name: string; quote: string; unit: string; from: [string, string, number]; to: [string, number]; basis?: string; doc?: { url: string; file: string; date: string } };
const Q: [string, string] = ["Q2 FY26", "2025-09-30"], H: [string, string] = ["H1 FY26", "2025-09-30"];
const half = (name: string, a: number, b: number): New => ({ metric: "segment_revenue", name, quote: name, unit: "INR crore", from: [...H, a], to: ["H1 FY27", b] });
const AETHER_DOC = { url: "https://nsearchives.nseindia.in/corporate/AETHER_30102026120104_IP.pdf", file: "output/spotcheck-1215/aether-1217/AETHER_IP.pdf", date: "2026-10-30" };
const business = (name: string, a: number, b: number): New => ({ metric: "segment_revenue", name, quote: name, unit: "INR crore", from: [...Q, a], to: ["Q2 FY27", b], doc: AETHER_DOC });
// A copy named by its SHA-256, on this PC only, as for other hand-read documents.
const archived = (sha: string, bytes: Buffer) => { const file = `output/official-archive/${sha}.pdf`; fs.mkdirSync("output/official-archive", { recursive: true }); if (!fs.existsSync(file)) fs.writeFileSync(file, bytes); return pathToFileURL(file).href; };
const FIX: Record<string, { dirs: [string, string]; drop: string; add: New[] }> = {
  DBL: { dirs: ["fcs-xbrl-micro/q0", "fcs-nse-pres-micro-q0"], drop: "production_volume", add: [{ metric: "production_volume", name: "production_volume", unit: "million tonnes",
    quote: "Coal Production (Mn MT), Siarmal and Pachhwara added: 4.40 + 1.19 and 5.13 + 0.97", from: [...Q, 5.59], to: ["Q2 FY27", 6.1],
    doc: { url: "https://nsearchives.nseindia.in/corporate/DBL_12112026171526_InvestorPresentationsd.pdf", file: "output/spotcheck-1215/rest/DBL__2.pdf", date: "2026-11-12" } }] },
  FLAIR: { dirs: ["fcs-xbrl-rest200/q0", "fcs-web-rest200-q0"], drop: "segment_revenue", add: [half("Pens Revenue", 423, 451), half("Creative Revenue", 135, 168), half("Steel Bottles & Houseware Revenue", 38, 35)] },
  // Presentation page 3, Rs million shown in crore; the printed growth in its Q&A document (50.03%, 23.91%, 1.23%) agrees.
  AETHER: { dirs: ["fcs-xbrl-watchlist/q0", "fcs-nse-pres-q0"], drop: "capacity_utilization", add: [
    business("Contract Exclusive Manufacturing", 131.3, 197.0), business("Contract Research & Manufacturing Services", 25.1, 31.1), business("Large Scale Manufacturing", 113.9, 115.3)] },
  TENNIND: { dirs: ["fcs-xbrl-477/q0", "fcs-nse-pres-477q0r"], drop: "market_share", add: [] },
  REGAAL: { dirs: ["fcs-web-band1500-q0", "fcs-web-band1500-q0"], drop: "capacity_utilization", add: [] },
  SEJALLTD: { dirs: ["fcs-xbrl-band1500/q0", "fcs-web-band1500-q0"], drop: "capacity_utilization", add: [] },
  PRECAM: { dirs: ["fcs-xbrl-band1500/q0", "fcs-web-band1500-q0"], drop: "sales_volume", add: [] },
  E2E: { dirs: ["fcs-xbrl-rest200/q0", "fcs-web-rest200-q0"], drop: "production_volume", add: [] },
};
fs.rmSync("output/fcs-flowfix-1217", { recursive: true, force: true });
fs.mkdirSync(`${OUT}/raw`, { recursive: true });
fs.mkdirSync("output/fcs-flowfix-1217/w0/raw", { recursive: true });
const scores: any[] = [];
for (const [symbol, fix] of Object.entries(FIX)) {
  const payload: any = mergedPayload(`output/${fix.dirs[0]}`, `output/${fix.dirs[1]}`, symbol)!.payload;
  const old = payload.candidates.filter((c: any) => c.canonical_metric_id === fix.drop), model = old[0];
  if (!old.length) throw new Error(`${symbol}: no ${fix.drop} row`);
  const gone = new Set(old.map((c: any) => c.candidate_id)), check = payload.validations.find((v: any) => v.candidate_id === model.candidate_id);
  payload.candidates = payload.candidates.filter((c: any) => !gone.has(c.candidate_id));
  payload.validations = payload.validations.filter((v: any) => !gone.has(v.candidate_id));
  fix.add.forEach((n, i) => {
    const id = `${model.candidate_id}-flowfix-${i + 1}`, base = payload.documents.find((d: any) => d.document_id === model.current_document_id);
    let document = model.current_document_id;
    if (n.doc) {
      const bytes = fs.readFileSync(n.doc.file), sha = crypto.createHash("sha256").update(bytes).digest("hex");
      document = `doc-${sha}`;
      if (!payload.documents.some((d: any) => d.document_id === document)) payload.documents.push({ ...base, document_id: document, source_url: n.doc.url, resolved_url: n.doc.url, published_at: `${n.doc.date}T00:00:00.000Z`, sha256: sha, content_length: bytes.length, archive_uri: archived(sha, bytes) });
    }
    const locator = { quoted_label: n.quote };
    payload.candidates.push({ ...model, candidate_id: id, canonical_metric_id: n.metric, source_metric_label: n.name,
      previous_period: { label: n.from[0], end_date: n.from[1] }, current_period: { label: n.to[0], end_date: "2026-09-30" },
      comparison_basis: "same_quarter_prior_year", comparison_rule_id: "same-quarter-prior-year-v1",
      previous_raw_value: n.from[2], previous_canonical_value: n.from[2], current_raw_value: n.to[1], current_canonical_value: n.to[1],
      previous_raw_unit: n.unit, current_raw_unit: n.unit, canonical_unit: n.unit, conversion_rule_id: "identity-v1",
      previous_document_id: document, current_document_id: document, previous_source_locator: locator, current_source_locator: locator, extraction_method: "read_by_hand_from_company_document" });
    payload.validations.push({ ...check, validation_id: `validation-${id}`, candidate_id: id });
  });
  const used = new Set(payload.candidates.flatMap((c: any) => [c.previous_document_id, c.current_document_id]));
  payload.documents = payload.documents.filter((d: any) => used.has(d.document_id));
  payload.symbol = symbol;
  fs.writeFileSync(`${OUT}/raw/${symbol}-2026-12-17T000000000Z.json`, JSON.stringify({ status: "corrected", manual_correction: NOTE, payload }, null, 1));
  const ready = normalisePayload(payload).payload, result: any = (score as any)({ symbol, ...ready });
  const provisional = provisionalScore(symbol, ready, result);
  if (!result.score_publishable && provisional === null) throw new Error(`${symbol}: ${JSON.stringify(result.reasons)}`);
  const rejected = (result.rejected_candidates || []).map((r: any) => `${r.candidate_id} ${JSON.stringify(r.checks ?? r.reason)}`);
  if (rejected.length) console.log(symbol, "REJECTED", rejected);
  scores.push({ symbol, fcs: result.fcs_score ?? null, publishable: result.score_publishable === true, ...(provisional !== null ? { provisional_fcs: provisional, provisional: true } : {}) });
  console.log(symbol, result.fcs_score ?? `${provisional} (three factors)`);
}
fs.writeFileSync(`${OUT}/scores.json`, JSON.stringify(scores, null, 1));
