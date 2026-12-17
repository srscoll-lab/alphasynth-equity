/**
 * Data for the Business Change landing page (public/data/business-change-landing.json).
 * Rule: outside NSE's top-750 index lists, three comparable quarters, and revenue, profit and operating margin all available.
 * Prices: split-adjusted closes from the local Yahoo cache at the four quarter ends that bound the three scored quarters. No downloads.
 * Usage: node scripts/build-business-change-landing.mjs [--no-prices]
 * --no-prices leaves every price out of the file, and the page then hides its price lines. Yahoo's terms do not allow its
 * prices to be redistributed (checked 17 Dec 2026), so the owner decides this before the page goes live.
 */
import fs from "node:fs";
import path from "node:path";
import { measureLabel, unusualEarlierPeriod } from "../src/measure-labels.ts";

const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const batch = read("public/data/fcs-research-batch-20261130.json");
const radarFile = read("src/data/bmsMomentumRadarExpanded.json");
const radar = new Map(radarFile.companies.map((company) => [company.symbol, company]));
const cacheRoot = "output/momentum-market-cache-expanded";
const PERIODS = ["Q4 FY26", "Q1 FY27", "Q2 FY27"];
const PRICE_DATES = ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"];
const LABEL = { revenue: "Revenue", pat: "Profit after tax", ebitda_margin: "Operating margin (computed)", net_worth: "Net worth" };
const withPrices = !process.argv.includes("--no-prices");
const round = (value, digits = 2) => Number(value.toFixed(digits));
const daysBetween = (a, b) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

function observations(yahooSymbol) {
  const file = path.join(cacheRoot, `${yahooSymbol.replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
  return fs.existsSync(file) ? read(file).observations : null;
}
/** Percentage moves for each quarter and for the whole period, or the reason there is none. */
function priceMove(list) {
  if (!list) return { reason: "no price history" };
  const points = PRICE_DATES.map((date) => {
    const found = list.filter((item) => item.date <= date).at(-1);
    return found && daysBetween(found.date, date) <= 10 && found.close > 0 ? found : null;
  });
  if (points.some((point) => !point)) return { reason: "not traded through the whole period" };
  const span = list.filter((item) => item.date >= points[0].date && item.date <= points[3].date);
  // A one-day step above 25% is usually a split, bonus or demerger the price source has not adjusted for.
  if (span.some((item, index) => index && Math.abs(item.close / span[index - 1].close - 1) > 0.25)) return { reason: "a one-day price step that may be a split or demerger" };
  const move = (from, to) => round((points[to].close / points[from].close - 1) * 100, 1);
  return { total: move(0, 3), quarters: [move(0, 1), move(1, 2), move(2, 3)] };
}
const SMALL = new Set(["RPSG"]);
function displayName(name) {
  const base = name.trim().replace(/[\s,.]*(limited|ltd\.?)\s*$/i, "").trim();
  return base === base.toUpperCase() && base.length > 5 && base.includes(" ")
    ? base.split(/\s+/).map((word) => SMALL.has(word) ? word : word[0] + word.slice(1).toLowerCase()).join(" ") : base;
}

let outside = 0;
const companies = [];
const radarDates = [];
for (const company of batch.companies) {
  const market = radar.get(company.symbol);
  if (market?.market_cap_segment?.id !== "EXTENDED_NSE") continue;
  outside += 1;
  const checkpoints = (company.checkpoints ?? []).slice(-3);
  if (company.provisional || !company.lifecycle || checkpoints.length < 3) continue;
  const factor = (metric) => company.factors.find((item) => item.metric === metric);
  const [revenue, profit, margin] = ["revenue", "pat", "ebitda_margin"].map(factor);
  if (!revenue || !profit || !margin || !(revenue.previous > 0)) continue;
  if (checkpoints.map((item) => item.period).join() !== PERIODS.join() || checkpoints[2].fcs !== company.fcsScore) throw new Error(`${company.symbol}: quarters do not line up`);
  for (const item of company.factors) if (!/^https:\/\/nsearchives\.nseindia\.(in|com)\//.test(item.url ?? "")) throw new Error(`${company.symbol}: unexpected source address`);
  const price = !withPrices ? {} : priceMove(observations(market.yahoo_symbol ?? `${company.symbol}.NS`));
  radarDates.push(market.as_of_date);
  companies.push({
    symbol: company.symbol, name: displayName(company.companyName), scores: checkpoints.map((item) => item.fcs),
    revenue: [revenue.previous, revenue.current], profit: [round(profit.previous), round(profit.current)], margin: [round(margin.previous), round(margin.current)],
    activelyTraded: Boolean(market.liquidity_gate?.qualified), financial: company.lane === "financials",
    price: price.total === undefined ? null : price.total, priceQuarters: price.quarters ?? null, priceNote: price.reason ?? null,
    evidence: company.factors.map((item) => ({ label: LABEL[item.metric] ?? measureLabel(company.symbol, item), ...(/XBRL/.test(item.source) || !unusualEarlierPeriod(item) ? {} : { earlier: unusualEarlierPeriod(item) }), previous: round(item.previous), current: round(item.current), unit: item.unit, url: item.url, presentation: /presentation/i.test(item.source) })),
  });
}
companies.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
const benchmark = priceMove(observations("^CRSLDX"));
if (benchmark.total === undefined) throw new Error("Nifty 500 prices missing");
const output = { generatedAt: new Date().toISOString(), informationCutoff: batch.informationCutoff, tradingDataTo: radarDates.sort().at(-1), periods: PERIODS, priceDates: PRICE_DATES,
  nifty500: withPrices ? { total: benchmark.total, quarters: benchmark.quarters } : null, scoredOutsideTop750: outside, companies };
fs.writeFileSync("public/data/business-change-landing.json", JSON.stringify(output));
const change = companies.map((company) => company.scores[2] - company.scores[1]);
console.log(companies.length, "of", outside, "| improved", change.filter((x) => x >= 5).length, "weakened", change.filter((x) => x <= -5).length, "| Nifty 500", benchmark, "| price shown", companies.filter((c) => c.price !== null).length);
for (const company of companies.filter((item) => item.price === null)) console.log("no price:", company.symbol, company.priceNote);
const sorted = companies.filter((c) => c.price !== null).sort((a, b) => a.price - b.price);
console.log("extremes", sorted.slice(0, 4).map((c) => [c.symbol, c.price]), sorted.slice(-6).map((c) => [c.symbol, c.price]), fs.statSync("public/data/business-change-landing.json").size);
