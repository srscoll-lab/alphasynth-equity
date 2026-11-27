// Finds each company's investor presentation (and press release) for a quarter in NSE's announcements list and
// records its address in the site-profile store, so the guidance-grade reader (started with -NsePresentations)
// reads it for Execution. Owner decision 27 Nov 2026 (personal research; NSE terms risk accepted by the owner).
// Politeness as for XBRL: one listing request per company, >= 3 s apart, stop on 401/403/429 or a non-JSON reply,
// no circumvention. The PDFs themselves are downloaded later by the reader, one per chosen document.
//   node scripts/fetch-nse-presentations.mjs --symbols NAVINFLUOR,PFOCUS --ends 2026-09-30[,2026-06-30,...]
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { loadStore, saveStore } from "./fcs-site-profiles-learn.mjs";

const args = process.argv.slice(2);
const value = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback; };
const symbols = String(value("symbols", "")).split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
const ends = String(value("ends", "")).split(",").filter(Boolean);
if (!symbols.length || !ends.length) { console.log("Give --symbols A,B and --ends 2026-09-30[,...]"); process.exit(1); }
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36", Accept: "*/*" };
const CACHE = "output/nse-announcements-cache";
const LOG = "output/nse-xbrl-fetch-log.csv";
mkdirSync(CACHE, { recursive: true });
const MON = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12" };
const iso = (t) => { const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})/.exec(String(t || "")); return m ? `${m[3]}-${MON[m[2].toUpperCase()]}-${m[1]}` : null; };
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let requests = 0;

async function listing(symbol) {
  const cached = `${CACHE}/${symbol}.json`;
  if (existsSync(cached) && Date.now() - statSync(cached).mtimeMs < 86_400_000) return JSON.parse(readFileSync(cached, "utf8"));
  if (requests++ > 0) await sleep(3000);
  const url = `https://www.nseindia.com/api/corporate-announcements?index=equities&symbol=${encodeURIComponent(symbol)}`;
  const response = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) }).catch((e) => ({ status: e?.name || "error" }));
  writeFileSync(LOG, readFileSync(LOG, "utf8") + `"${new Date().toISOString()}","${response.status}","${url}"\n`);
  if ([401, 403, 429].includes(response.status)) throw new Error(`STOPPED: NSE answered ${response.status} (no retries, no workarounds)`);
  if (!response.ok) return [];
  let data; try { data = JSON.parse(await response.text()); } catch { throw new Error("STOPPED: listing was not JSON (possible block page)"); }
  const rows = (Array.isArray(data) ? data : data?.data || []).map((r) => ({ desc: r.desc, text: String(r.attchmntText || "").slice(0, 200), date: iso(r.an_dt || r.sort_date), url: r.attchmntFile }));
  writeFileSync(cached, JSON.stringify(rows));
  return rows;
}

const store = loadStore();
const today = new Date().toISOString().slice(0, 10);
try {
  for (const symbol of symbols) {
    const rows = await listing(symbol);
    const picked = [];
    for (const end of ends) {
      // Filed within ~80 days after the quarter end: the results season for that quarter.
      const window = rows.filter((r) => r.date && r.date > end && r.date <= addDays(end, 80) && /^https:\/\/nsearchives\.nseindia\.(com|in)\/corporate\/[^/]+\.pdf$/i.test(r.url || ""));
      const pick = (re) => window.filter((r) => re.test(r.desc || "") || re.test(r.text)).sort((a, b) => b.date.localeCompare(a.date))[0];
      for (const doc of [pick(/investor presentation|earnings presentation|analyst presentation/i), pick(/press release/i)].filter(Boolean))
        if (!picked.some((p) => p.url === doc.url)) picked.push({ ...doc, period_end: end });
    }
    const profile = store.profiles[symbol] || { symbol, domains: [] };
    profile.document_hosts = [...new Set([...(profile.document_hosts || []), "nsearchives.nseindia.in", "nsearchives.nseindia.com"])];
    const known = profile.known_documents || [];
    for (const doc of picked) if (!known.some((k) => k.url === doc.url))
      known.unshift({ url: doc.url, period_end: doc.period_end, factors: ["execution"], seen_on: today, source: "nse_company_presentation" });
    profile.known_documents = known;
    profile.notes = [...new Set([...(profile.notes || []), "27 Nov 2026: Execution read from the company's presentation filed on NSE (owner decision)."])];
    store.profiles[symbol] = profile;
    console.log(`${symbol}: ${picked.length} document(s) ${picked.map((p) => `${p.period_end}:${p.desc}`).join(" | ") || "— none found in the results windows"}`);
  }
} catch (error) {
  console.log(String(error.message || error));
}
saveStore(store);
console.log(`${requests} listing request(s) to NSE.`);
