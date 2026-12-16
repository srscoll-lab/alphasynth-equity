// Learning side of the per-company website-quirks store (data/fcs-company-site-profiles.json).
// After each guidance-grade evidence run, record what worked on the company's site: its domain,
// the documents that produced admitted figures, results pages scanned, file-name patterns that
// can be reused for the next quarter, and links found broken. Hand-written fields are never
// overwritten (domains, document_hosts, execution_hint, notes stay as the person set them).
//
// Seed from earlier run outputs:
//   node scripts/fcs-site-profiles-learn.mjs --seed output/fcs-phase-a-guidance-40/raw output/fcs-company-filings-trial/raw
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

export const STORE_PATH = "data/fcs-company-site-profiles.json";
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const EXCHANGE = /(^|\.)(nseindia|bseindia)\.com$/i;

export function loadStore(path = STORE_PATH) {
  if (!existsSync(path)) return { schema_version: "1.0.0", updated_on: null, profiles: {} };
  return JSON.parse(readFileSync(path, "utf8"));
}
export function saveStore(store, path = STORE_PATH) {
  const sorted = Object.fromEntries(Object.entries(store.profiles).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(path, JSON.stringify({ ...store, profiles: sorted }, null, 2) + "\n");
}

const hostOf = (raw) => { try { return new URL(raw).hostname.toLowerCase(); } catch { return ""; } };
const rootOf = (host) => host.replace(/^www\./, "");

/**
 * Turn a document URL for quarter `periodEnd` into a reusable template, or null when the
 * URL holds a date part that cannot be predicted (upload folders, publication days, CMS ids).
 */
export function templateFromUrl(url, periodEnd) {
  let path;
  try { path = decodeURIComponent(new URL(url).pathname); } catch { return null; }
  const year = Number(periodEnd.slice(0, 4)); const month = Number(periodEnd.slice(5, 7));
  const q = month === 3 ? 4 : month / 3 - 1; const fyEnd = month === 3 ? year : year + 1; const fy = String(fyEnd % 100).padStart(2, "0");
  const name = MONTHS[month - 1];
  // Upload folders (wp-content/uploads/2026/10) and CMS ids change with the publication date: not predictable.
  if (/\/20\d\d\/\d\d\//.test(path) || /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(path) || /\d{8}/.test(path.replace(/20\d\d-?20\d\d/, ""))) return null;
  let t = path; let hits = 0;
  const sub = (re, fn) => { t = t.replace(re, (...m) => { hits++; return fn(...m); }); };
  sub(new RegExp(`FY[-_ ]?${fyEnd - 1}[-_ ]?(?:20)?${fy}(?!\\d)`, "gi"), (m) => m.replace(String(fyEnd - 1), "{fystart}").replace(new RegExp(`(?:20)?${fy}$`), (x) => x.length === 4 ? "{fyyyy}" : "{fy}"));
  sub(new RegExp(`([Qq])${q}([-_ ]?)(FY|fy)([-_ ]?)(20)?${fy}(?!\\d)`, "g"), (m, Q, s1, F, s2, c) => `${Q}{q}${s1}${F}${s2}${c ? "{fyyyy}" : "{fy}"}`);
  sub(new RegExp(`${name}([-_ ]?)${year}`, "gi"), (m, s) => `${/^[A-Z]{2}/.test(m) ? "{MONTH}" : /^[A-Z]/.test(m) ? "{Month}" : "{month}"}${s}{yyyy}`);
  sub(new RegExp(`(?<![a-z])${name.slice(0, 3)}([-_ ]?)(20)?${String(year % 100).padStart(2, "0")}(?!\\d)`, "gi"), (m, s, c) => `${/^[A-Z]/.test(m) ? "{Mon}" : "{mon}"}${s}${c ? "{yyyy}" : "{yy}"}`);
  if (!hits) return null;
  // Any other year or month left in the path would be stale next quarter.
  if (/20\d\d/.test(t.replace(/\{[a-zA-Z]+\}/g, "")) || new RegExp(MONTHS.join("|"), "i").test(t)) return null;
  const u = new URL(url);
  return `${u.origin}${encodeURI(t).replace(/%7B/g, "{").replace(/%7D/g, "}")}`;
}

/** Merge what one evidence run shows into the company's profile. Returns the updated profile. */
export function learnFromPayload(store, { symbol, companyName = undefined, payload, today = new Date().toISOString().slice(0, 10) }) {
  const sym = String(symbol).toUpperCase();
  const old = store.profiles[sym] || { symbol: sym, domains: [], source: "learned" };
  const p = { ...old, symbol: sym, company_name: old.company_name || companyName };
  const diagnostics = Array.isArray(payload?.diagnostics) ? payload.diagnostics : [];
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
  const validations = Array.isArray(payload?.validations) ? payload.validations : [];
  const documents = Array.isArray(payload?.documents) ? payload.documents : [];
  const qualified = new Set(validations.filter((v) => v?.status === "qualified").map((v) => v.candidate_id));
  const admitted = candidates.filter((c) => qualified.has(c.candidate_id));
  const docUrl = new Map(documents.map((d) => [d.document_id, d.source_url]));

  // Domains: hand-set domains always win. Learned domains follow the latest run that admitted
  // figures: the company site whose files were used comes first (Apollo Tyres' first run had
  // picked apollohospitals.com; a later run used corporate.apollotyres.com).
  const manual = old.source === "manual" || old.source === "manual+learned";
  if (!manual && (admitted.length || !p.domains?.length)) {
    const found = (diagnostics.find((d) => d.outcome === "company_website_domain_search" || d.outcome === "site_profile_used")?.domains || []).map(rootOf);
    const usedHosts = [...new Set(admitted.map((c) => rootOf(hostOf(docUrl.get(c.current_document_id) || ""))).filter(Boolean))];
    // A file host that is a subdomain of a found site (media.aplapollo.com) is covered by that site.
    const usedSites = usedHosts.map((h) => found.find((f) => h === f || h.endsWith("." + f)) || h);
    const next = [...new Set([...usedSites, ...found])].filter((h) => h && !EXCHANGE.test(h)).slice(0, 2);
    if (next.length) p.domains = next;
    else if (!p.domains?.length) p.domains = found.filter((h) => !EXCHANGE.test(h)).slice(0, 2);
  }

  // Documents that produced admitted figures, with their factors.
  const byUrl = new Map();
  for (const c of admitted) {
    const url = docUrl.get(c.current_document_id); const end = c.current_period?.end_date;
    if (!url || !end || EXCHANGE.test(hostOf(url))) continue;
    const row = byUrl.get(url) || { url, period_end: end, factors: [], seen_on: today };
    const before = (p.known_documents || []).find((d) => d.url === url);
    if (before?.source && !row.source) row.source = before.source; // keep the proof that it came from the company's own NSE list
    if (!row.factors.includes(c.factor_id)) row.factors.push(c.factor_id);
    byUrl.set(url, row);
  }
  const known = [...byUrl.values(), ...(p.known_documents || []).filter((d) => !byUrl.has(d.url))]
    .sort((a, b) => b.period_end.localeCompare(a.period_end) || b.seen_on.localeCompare(a.seen_on)).slice(0, 12);
  if (known.length) p.known_documents = known;

  // Reusable file patterns (hand-set templates kept; learned ones added).
  const templates = new Set(p.url_templates || []);
  for (const row of byUrl.values()) { const t = templateFromUrl(row.url, row.period_end); if (t) templates.add(t); }
  if (templates.size) p.url_templates = [...templates].slice(0, 8);
  const names = new Set(p.file_name_examples || []);
  for (const row of byUrl.values()) { try { names.add(decodeURIComponent(new URL(row.url).pathname.split("/").pop())); } catch { /* skip */ } }
  if (names.size) p.file_name_examples = [...names].slice(-8);

  // Results pages that were scanned or rendered on the company's site (not the home page or sitemap).
  const pages = new Set(p.results_pages || []);
  for (const d of diagnostics) {
    if (!["issuer_index_scanned", "issuer_index_rendered"].includes(d.outcome) || !d.url) continue;
    try {
      const u = new URL(d.url);
      if (u.pathname === "/" || /sitemap/i.test(u.pathname) || !/result|financial|quarter|earning|presentation|press|investor/i.test(u.pathname)) continue;
      if (/notice|policy|policies|governance|agm|iepf|shareholding|regulation|disclosure|kyc|form/i.test(u.pathname)) continue;
      if (pages.size < 5) pages.add(u.href);
    } catch { /* skip */ }
  }
  if (pages.size) p.results_pages = [...pages];

  // How links are hidden.
  const rendered = diagnostics.filter((d) => d.outcome === "issuer_index_rendered");
  if (rendered.length && admitted.length && (!p.link_hiding || p.link_hiding === "unknown" || p.link_hiding === "plain")) { p.link_hiding = "javascript"; p.render_pages = true; }
  if (!p.link_hiding) p.link_hiding = diagnostics.some((d) => d.outcome === "issuer_index_scanned") ? "plain" : "unknown";

  // Broken links: profile URLs (templates, known documents) that now answer 404/410.
  const profileUrls = new Set([...(p.known_documents || []).map((d) => d.url)]);
  const broken = new Map((p.broken || []).map((b) => [b.url, b]));
  for (const d of diagnostics) {
    const url = d.sourceUrl || d.url;
    if (!url || !["http_error", "issuer_index_http_error"].includes(d.outcome) || !/^(404|410)$/.test(String(d.detail))) continue;
    const fromTemplate = (p.url_templates || []).some((t) => { const re = new RegExp("^" + t.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\\?\{[a-zA-Z]+\\?\}/g, "[^/]+") + "$"); return re.test(url); });
    if (profileUrls.has(url) || fromTemplate || (p.results_pages || []).includes(url)) broken.set(url, { url, problem: `HTTP ${d.detail}`, seen_on: today });
  }
  if (broken.size) p.broken = [...broken.values()].slice(-20);
  if (p.broken?.length && p.results_pages) p.results_pages = p.results_pages.filter((u) => !broken.has(u));

  const factors = [...new Set(admitted.map((c) => c.factor_id))].sort();
  p.last_run = { date: today, factors, missing: ["earnings", "economics", "execution", "balance_sheet"].filter((f) => !factors.includes(f)) };
  p.updated_on = today;
  if (old.source === "manual") p.source = "manual+learned";
  else if (!old.source) p.source = "learned";
  store.profiles[sym] = p;
  store.updated_on = today;
  return p;
}

// CLI: seed the store from saved run outputs (latest file per symbol is applied last).
if (process.argv[1] && basename(process.argv[1]) === "fcs-site-profiles-learn.mjs" && process.argv.includes("--seed")) {
  const dirs = process.argv.slice(process.argv.indexOf("--seed") + 1).filter((a) => !a.startsWith("--"));
  const store = loadStore();
  const files = dirs.flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => join(dir, f)))
    .sort((a, b) => basename(a).replace(/^[A-Z0-9&-]+?-(?=20)/, "").localeCompare(basename(b).replace(/^[A-Z0-9&-]+?-(?=20)/, "")));
  let n = 0;
  for (const file of files) {
    const symbol = basename(file).split(/-(?=20\d\d-)/)[0];
    const raw = JSON.parse(readFileSync(file, "utf8"));
    if (!raw?.payload) continue;
    learnFromPayload(store, { symbol, payload: raw.payload, today: basename(file).match(/20\d\d-\d\d-\d\d/)?.[0] });
    n++;
  }
  saveStore(store);
  console.log(`Seeded ${n} run files into ${Object.keys(store.profiles).length} profiles (${STORE_PATH}).`);
}

/** Lay hand-checked fields (data/fcs-company-site-profiles-manual.json) over the store; they win over learning. */
export function applyManual(store, manual, today = new Date().toISOString().slice(0, 10)) {
  for (const [sym, fields] of Object.entries(manual.profiles || {})) {
    const old = store.profiles[sym] || { symbol: sym, domains: [] };
    const merged = { ...old, ...fields, symbol: sym };
    // Lists the run also learns into are combined, hand-written entries first.
    for (const key of ["results_pages", "url_templates", "file_name_examples", "notes"]) {
      if (fields[key] && old[key]) merged[key] = [...new Set([...fields[key], ...old[key]])];
    }
    merged.source = old.source === "learned" || old.source === "manual+learned" ? "manual+learned" : "manual";
    merged.updated_on = today;
    store.profiles[sym] = merged;
  }
  store.updated_on = today;
  return store;
}

if (process.argv[1] && basename(process.argv[1]) === "fcs-site-profiles-learn.mjs" && process.argv.includes("--apply-manual")) {
  const store = applyManual(loadStore(), JSON.parse(readFileSync("data/fcs-company-site-profiles-manual.json", "utf8")));
  delete store.profiles["NAM-INDIA"]; // financial company, replaced in Phase A
  saveStore(store);
  console.log(`Applied hand-checked quirks; ${Object.keys(store.profiles).length} profiles.`);
}
