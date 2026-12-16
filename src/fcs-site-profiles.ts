/**
 * Per-company website "quirks" store (owner direction, 18 Nov 2026).
 *
 * `data/fcs-company-site-profiles.json` remembers, for each company, what its
 * investor website does: the domain, the pages that list results, how links are
 * hidden (JavaScript lists, coded links, year selectors), file-name patterns,
 * where Execution figures (volumes, order book) are printed, and links found broken.
 * Every guidance-grade run reads it first, so known pages and patterns are tried
 * before any search. The Phase A runner writes what each run learns back to it
 * (scripts/fcs-site-profiles-learn.mjs).
 *
 * Profiles only steer WHERE to look. Every document found still passes the normal
 * download, company-domain, period and guidance-grade checks; a profile never
 * admits a figure by itself.
 */
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

export type LinkHiding = "plain" | "javascript" | "coded_links" | "year_selector" | "cms_uuid" | "unknown";

export type SiteProfile = {
  symbol: string;
  company_name?: string;
  /** Company website hosts, exactly as they answer (e.g. "www.asianpaints.com"). */
  domains: string[];
  /** Other hosts the company serves its own files from (CDN, CMS, S3). Added only by hand. */
  document_hosts?: string[];
  /** Investor pages that list results, presentations or press releases; scanned first. */
  results_pages?: string[];
  link_hiding?: LinkHiding;
  /** Render results pages with Firecrawl (lists filled in by JavaScript). */
  render_pages?: boolean;
  /**
   * File URL templates for a quarter. Placeholders: {q} 1-4, {fy} "27", {fyyyy} "2027",
   * {Month} "September", {month} "september", {Mon} "Sep", {mm} "09", {yyyy} "2026",
   * {fystart} "2026" (fiscal year start), {fyend} "2027".
   */
  url_templates?: string[];
  /** Plain file-name examples seen on the site, for people reading the store. */
  file_name_examples?: string[];
  /** Where the Execution figure is printed, passed to the reader as a hint. */
  execution_hint?: { metric: string; label?: string; where: string } | null;
  /** Documents that produced admitted figures, newest first. */
  known_documents?: Array<{ url: string; period_end: string; factors: string[]; seen_on: string; source?: string }>;
  broken?: Array<{ url: string; problem: string; seen_on: string }>;
  notes?: string[];
  /** URL parts that belong to another company on a shared domain (hyundai.com/ww/ is Hyundai Motor Company, Korea). */
  exclude_url_patterns?: string[];
  last_run?: { date: string; factors: string[]; missing: string[] } | null;
  updated_on?: string;
  source?: "manual" | "learned" | "manual+learned";
};

export type SiteProfileStore = { schema_version: string; updated_on?: string; profiles: Record<string, SiteProfile> };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function siteProfilesPath(): string {
  return resolve(process.env.FCS_SITE_PROFILES_PATH || "data/fcs-company-site-profiles.json");
}

let cached: { path: string; mtime: number; store: SiteProfileStore } | null = null;

/** Read the store, re-reading when the file changes (the runner updates it between companies). */
export function loadSiteProfiles(path = siteProfilesPath()): SiteProfileStore {
  try {
    const mtime = statSync(path).mtimeMs;
    if (cached && cached.path === path && cached.mtime === mtime) return cached.store;
    const store = JSON.parse(readFileSync(path, "utf8")) as SiteProfileStore;
    if (!store || typeof store.profiles !== "object") throw Error("bad store");
    cached = { path, mtime, store };
    return store;
  } catch {
    return { schema_version: "1.0.0", profiles: {} };
  }
}

export function siteProfileFor(symbol: string, store = loadSiteProfiles()): SiteProfile | null {
  return store.profiles[String(symbol || "").toUpperCase()] || null;
}

const HOST = /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/;

/** Root domains to trust for this company (www. removed), document hosts included. */
export function profileTrustedDomains(profile: SiteProfile | null): string[] {
  if (!profile) return [];
  const hosts = [...(profile.domains || []), ...(profile.document_hosts || [])]
    .map(host => String(host).toLowerCase().trim().replace(/^www\./, ""))
    // Exchange hosts never count, except NSE's company-filing archive when the owner's NSE-presentations switch is on.
    .filter(host => HOST.test(host) && (!/(^|\.)(nseindia|bseindia)\.(com|in)$/.test(host)
      || (process.env.FCS_ALLOW_NSE_PRESENTATIONS === "true" && /^nsearchives\.nseindia\.(com|in)$/.test(host))));
  return [...new Set(hosts)];
}

/** Fill a URL template for the quarter ending `quarterEnd` (YYYY-MM-DD). */
export function fillUrlTemplate(template: string, quarterEnd: string): string {
  const year = Number(quarterEnd.slice(0, 4));
  const month = Number(quarterEnd.slice(5, 7));
  const q = month === 3 ? 4 : month / 3 - 1;
  const fyEnd = month === 3 ? year : year + 1;
  const name = MONTHS[month - 1];
  const values: Record<string, string> = {
    q: String(q), fy: String(fyEnd % 100).padStart(2, "0"), fyyyy: String(fyEnd), fyend: String(fyEnd), fystart: String(fyEnd - 1), fys: String((fyEnd - 1) % 100).padStart(2, "0"),
    Month: name, month: name.toLowerCase(), MONTH: name.toUpperCase(), Mon: name.slice(0, 3), mon: name.slice(0, 3).toLowerCase(),
    mm: String(month).padStart(2, "0"), yyyy: String(year), yy: String(year % 100).padStart(2, "0"), dd: quarterEnd.slice(8, 10),
  };
  return template.replace(/\{([A-Za-z]+)\}/g, (whole, key) => values[key] ?? whole);
}

/** Candidate URLs from the profile for one quarter: templates first, then known documents for that quarter. */
export function profileCandidateUrls(profile: SiteProfile | null, quarterEnd: string): Array<{ uri: string; title: string }> {
  if (!profile) return [];
  const trusted = profileTrustedDomains(profile);
  const ok = (raw: string) => {
    try {
      const url = new URL(raw);
      return url.protocol === "https:" && trusted.some(root => url.hostname === root || url.hostname.endsWith("." + root));
    } catch { return false; }
  };
  const broken = new Set((profile.broken || []).map(item => item.url));
  const out = new Map<string, { uri: string; title: string }>();
  for (const template of profile.url_templates || []) {
    const uri = fillUrlTemplate(template, quarterEnd);
    if (ok(uri) && !broken.has(uri)) out.set(uri, { uri, title: `Site profile pattern for quarter ended ${quarterEnd}` });
  }
  for (const doc of profile.known_documents || []) {
    if (doc.period_end === quarterEnd && ok(doc.url) && !broken.has(doc.url)) out.set(doc.url, { uri: doc.url, title: `Site profile: document used before (${doc.factors.join(", ")})` });
  }
  return [...out.values()].slice(0, 12);
}

/** Results pages to scan first (company hosts only). */
export function profileSeedPages(profile: SiteProfile | null): string[] {
  if (!profile) return [];
  const trusted = profileTrustedDomains(profile);
  return (profile.results_pages || []).filter(raw => {
    try { const url = new URL(raw); return url.protocol === "https:" && trusted.some(root => url.hostname === root || url.hostname.endsWith("." + root)); }
    catch { return false; }
  }).slice(0, 6);
}

/** One line for the reader prompt: where this company prints its Execution figure. */
export function executionHintText(profile: SiteProfile | null): string {
  const hint = profile?.execution_hint;
  if (!hint?.metric || !hint.where) return "";
  return `SITE PROFILE HINT (where to look, not evidence): this company prints its Execution figure ${hint.label ? `"${hint.label}" ` : ""}(${hint.metric}) in ${hint.where}. `;
}

/**
 * Coded download links such as RailTel's `download.php?f=<base64>` hide the file name.
 * Returns the decoded name (for ranking only) when a query value is base64 text that
 * decodes to a readable path; otherwise null.
 */
export function decodeCodedLinkName(href: string): string | null {
  let url: URL;
  try { url = new URL(href, "https://example.invalid/"); } catch { return null; }
  for (const value of url.searchParams.values()) {
    if (value.length < 8 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) continue;
    try {
      const text = Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      if (/^[\x20-\x7e]{4,}$/.test(text) && /[a-z]{3}/i.test(text) && /[./_\- ]/.test(text)) return text;
    } catch { /* not base64 */ }
  }
  return null;
}

/** A test for URLs the profile says belong to someone else on a shared domain. */
export function profileExcludes(profile: SiteProfile | null): (url: string) => boolean {
  const parts = (profile?.exclude_url_patterns || []).map(part => String(part).toLowerCase()).filter(Boolean);
  return (url: string) => { const text = String(url || "").toLowerCase(); return parts.some(part => text.includes(part)); };
}

const filingName = (url: string) => { try { return decodeURIComponent(new URL(url).pathname.split("/").pop() || "").toLowerCase(); } catch { return ""; } };

/**
 * Whose filing is it? NSE keeps every company's filings in one folder, so a web search limited to that host also
 * returns other companies' documents (15 Dec 2026: Ethos was scored on CleanMax's segments, BEL on Data Patterns'
 * order book). An NSE archive PDF is used for a company only when it is in that company's own NSE announcement
 * list, saved by scripts/fetch-nse-presentations.mjs. No list means no NSE document. Other hosts are not affected.
 */
export function nseFilingBelongsTo(symbol: string, url: string, profile: SiteProfile | null = siteProfileFor(symbol),
  listingDir = resolve("output/nse-announcements-cache")): boolean {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  if (!/^nsearchives\.nseindia\.(com|in)$/.test(host)) return true;
  const name = filingName(url);
  if (!name) return false;
  if ((profile?.known_documents || []).some(doc => doc.source === "nse_company_presentation" && filingName(doc.url) === name)) return true;
  try {
    const rows = JSON.parse(readFileSync(resolve(listingDir, `${String(symbol || "").toUpperCase()}.json`), "utf8"));
    return Array.isArray(rows) && rows.some((row: any) => filingName(String(row?.url || "")) === name);
  } catch { return false; }
}
