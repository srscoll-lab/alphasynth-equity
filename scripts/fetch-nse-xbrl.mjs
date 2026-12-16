// Polite fetch of NSE results XBRL files for the owner's personal research (owner decision, 26 Nov 2026).
// NSE's Terms of Use bar automated collection; the owner accepted that risk. Conditions kept here:
//   - one request at a time, at least 3 seconds apart; the owner starts each run (no schedule);
//   - stop at once on 401/403/429, a non-JSON listing, or repeated errors; no proxies, no IP rotation, no block circumvention;
//   - files keep NSE's own names (the reader rebuilds each file's NSE address from the name).
// Usage:
//   node scripts/fetch-nse-xbrl.mjs --symbols BPCL,HEROMOTOCO,CARTRADE      (quarters from the lifecycle target files)
//   node scripts/fetch-nse-xbrl.mjs --all [--max-requests 250] [--dry-run]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const value = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback; };
const flag = (name) => args.includes(`--${name}`);
const DELAY_MS = Math.max(3000, Number(value("delay-ms", "3000")));
const MAX_REQUESTS = Number(value("max-requests", "250"));
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36", Accept: "*/*" };
const ROOT = "data/nse-xbrl-manual";
const LOG = value("log", "output/nse-xbrl-fetch-log.csv"); // --log: a separate request log per stream (14 Dec, two streams)

const back1 = JSON.parse(readFileSync("data/fcs-lifecycle-targets-back1.json", "utf8"));
const back2 = JSON.parse(readFileSync("data/fcs-lifecycle-targets-back2.json", "utf8"));
const symbols = flag("all") ? Object.keys(back1) : String(value("symbols", "")).split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
if (!symbols.length) { console.log("Give --symbols A,B or --all"); process.exit(1); }

const yearBefore = (iso) => `${Number(iso.slice(0, 4)) - 1}${iso.slice(4)}`;
const nextQuarter = (end) => { const d = new Date(`${end}T00:00:00Z`); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 4, 0)).toISOString().slice(0, 10); };
const half = (e) => (e.endsWith("-06-30") ? `${e.slice(0, 4)}-03-31` : e.endsWith("-12-31") ? `${e.slice(0, 4)}-09-30` : e);
// --quarter 2026-09-30: that quarter, a year earlier, and their half-year balance sheets, for any symbol (Phase A).
const QUARTER = value("quarter", "");
function neededEnds(symbol) {
  // --ends 2025-06-30[,..]: exactly these quarter ends (e.g. Q1 files for half-year back-calculation).
  if (value("ends", "")) return String(value("ends", "")).split(",").filter(Boolean).sort();
  if (QUARTER) return [...new Set([QUARTER, yearBefore(QUARTER), half(QUARTER), yearBefore(half(QUARTER))])].sort();
  if (!back1[symbol]) return [];
  const quarters = [nextQuarter(back1[symbol].target), back1[symbol].target, back2[symbol].target];
  return [...new Set(quarters.flatMap((q) => [q, yearBefore(q), half(q), yearBefore(half(q))]))].sort();
}
const MON = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12" };
const isoFromNse = (text) => { const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})/.exec(String(text || "")); return m ? `${m[3]}-${MON[m[2].toUpperCase()]}-${m[1]}` : null; };
const nseDateTime = (text) => { const m = /^(\d{2})-([A-Za-z]{3})-(\d{4}) (\d{2}:\d{2}:\d{2})/.exec(String(text || "")); return m ? `${m[3]}-${MON[m[2].toUpperCase()]}-${m[1]}T${m[4]}` : ""; };

let requests = 0, consecutiveErrors = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Stop extends Error {}
async function get(url, kind) {
  if (requests >= MAX_REQUESTS) throw new Stop(`request limit ${MAX_REQUESTS} reached`);
  if (requests > 0) await sleep(DELAY_MS);
  requests++;
  let status, body = null;
  try {
    const response = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
    status = response.status;
    if (response.ok) body = kind === "json" ? await response.text() : Buffer.from(await response.arrayBuffer());
  } catch (error) { status = error?.name || "error"; }
  writeLog([new Date().toISOString(), status, url]);
  if ([401, 403, 429].includes(status)) throw new Stop(`NSE answered ${status}: stopping as agreed (no retries, no workarounds)`);
  if (body === null) { if (++consecutiveErrors >= 3) throw new Stop("three failed requests in a row"); return null; }
  consecutiveErrors = 0;
  if (kind === "json") { try { return JSON.parse(body); } catch { throw new Stop("listing was not JSON (possible block page)"); } }
  return body;
}
function writeLog(cells) {
  mkdirSync("output", { recursive: true });
  const line = cells.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",") + "\n";
  writeFileSync(LOG, (existsSync(LOG) ? readFileSync(LOG, "utf8") : "at,status,url\n") + line);
}

/** Listing rows (integrated filing, 2025 onwards; else the older results listing) as {end, basis, xbrl, broadcast}. */
async function listing(symbol) {
  const rows = [];
  const integrated = await get(`https://www.nseindia.com/api/integrated-filing-results?index=equities&type=${encodeURIComponent("Integrated Filing- Financials")}&symbol=${encodeURIComponent(symbol)}`, "json");
  for (const r of (Array.isArray(integrated) ? integrated : integrated?.data || [])) {
    const end = isoFromNse(r.qe_Date); const xbrl = String(r.xbrl || "");
    if (end && /^https:\/\/nsearchives\.nseindia\.(?:com|in)\/.+\.xml$/i.test(xbrl))
      rows.push({ end, basis: String(r.consolidated || "").toLowerCase(), xbrl, broadcast: nseDateTime(r.broadcast_Date), source: "integrated" });
  }
  return rows;
}
async function olderListing(symbol) {
  const rows = [];
  const older = await get(`https://www.nseindia.com/api/corporates-financial-results?index=equities&symbol=${encodeURIComponent(symbol)}&period=Quarterly`, "json");
  for (const r of (Array.isArray(older) ? older : [])) {
    const end = isoFromNse(r.toDate); const xbrl = String(r.xbrl || "");
    if (end && /^https:\/\/nsearchives\.nseindia\.(?:com|in)\/.+\.xml$/i.test(xbrl))
      rows.push({ end, basis: String(r.consolidated || "").toLowerCase().startsWith("con") ? "consolidated" : "standalone", xbrl, broadcast: nseDateTime(r.broadCastDate || r.filingDate), source: "older" });
  }
  return rows;
}

const summary = [];
try {
  for (const symbol of symbols) {
    const ends = neededEnds(symbol);
    if (!ends.length) { summary.push(`${symbol}: not in the lifecycle target files; skipped`); continue; }
    const dir = `${ROOT}/${symbol}`; mkdirSync(dir, { recursive: true });
    const have = new Set(existsSync(dir) ? readdirSync(dir) : []);
    let rows = await listing(symbol);
    if (ends.some((end) => !rows.some((r) => r.end === end))) rows = rows.concat(await olderListing(symbol));
    // One basis for the whole company: consolidated if it covers every needed quarter, else standalone.
    const covers = (basis) => ends.every((end) => rows.some((r) => r.end === end && r.basis === basis));
    // --basis standalone (27 Nov 2026): banks print NPA %, return on assets and capital ratios only in standalone results.
    const basis = value("basis", "") || (covers("consolidated") ? "consolidated" : covers("standalone") ? "standalone" : "consolidated");
    const picked = [], gaps = [];
    for (const end of ends) {
      // Latest broadcast for that quarter and basis (a revised filing replaces the original).
      const row = rows.filter((r) => r.end === end && r.basis === basis).sort((a, b) => b.broadcast.localeCompare(a.broadcast))[0];
      if (row) picked.push(row); else gaps.push(end);
    }
    let fetched = 0, kept = 0;
    for (const row of picked) {
      const name = row.xbrl.split("/").pop();
      if (have.has(name)) { kept++; continue; }
      if (flag("dry-run")) { console.log(`would fetch ${symbol} ${row.end} ${basis}: ${name}`); continue; }
      const body = await get(row.xbrl, "file");
      if (body && /<xbrli:xbrl/i.test(body.toString("utf8", 0, 4000))) {
        writeFileSync(`${dir}/${name}`, body); fetched++;
        // Exact NSE address and broadcast time, next to the file (the reader prefers these to the file name).
        const sourcesPath = `${dir}/_sources.json`;
        const sources = existsSync(sourcesPath) ? JSON.parse(readFileSync(sourcesPath, "utf8")) : {};
        sources[name] = { url: row.xbrl, broadcast: row.broadcast, quarter_end: row.end, basis, listing: row.source };
        writeFileSync(sourcesPath, JSON.stringify(sources, null, 1));
      }
      else gaps.push(`${row.end} (download failed)`);
    }
    summary.push(`${symbol}: ${basis}, ${picked.length}/${ends.length} quarters listed, ${fetched} fetched, ${kept} already saved${gaps.length ? `; missing ${gaps.join(", ")}` : ""}`);
    console.log(summary.at(-1));
  }
} catch (error) {
  if (error instanceof Stop) summary.push(`STOPPED: ${error.message}`); else throw error;
  console.log(summary.at(-1));
}
console.log(`\n${requests} requests to NSE, at least ${DELAY_MS / 1000}s apart. Log: ${LOG}`);
