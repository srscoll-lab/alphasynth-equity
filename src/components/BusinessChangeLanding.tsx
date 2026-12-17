import { unitText } from "../measure-labels";
import { DeepDiveButton } from "../deep-dive-access";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import BusinessChangeMap from "./BusinessChangeMap";

type Evidence = { label: string; previous: number; current: number; unit: string; url: string; presentation: boolean; earlier?: string };
export type LandingCompany = {
  symbol: string; name: string; scores: [number, number, number]; revenue: [number, number]; profit: [number, number]; margin: [number, number];
  activelyTraded: boolean; financial: boolean; price: number | null; priceQuarters: number[] | null; priceNote: string | null; evidence: Evidence[];
};
export type LandingData = {
  informationCutoff: string; tradingDataTo: string; periods: string[]; priceDates: string[]; nifty500: { total: number; quarters: number[] } | null;
  scoredOutsideTop750: number; companies: LandingCompany[];
};
type Filter = "all" | "up" | "down" | "same";
type View = "list" | "map";
type Props = {
  onOpenReport: (symbol: string) => void;
  onDeepDive: (company: { symbol: string; company_name: string; bms_status: "ready" }) => void;
  onOpenRadar: (symbol?: string) => void;
  onOpenLibrary: () => void;
  onOpenSectors: () => void;
  onOpenWatchList: () => void;
};

const PAGE = 25;
const filters: Array<[Filter, string]> = [["all", "All companies"], ["up", "Improved"], ["down", "Weakened"], ["same", "Little change"]];
// Kept while the visitor reads a report, so coming back does not lose their place.
const session: { view: View; filter: Filter; query: string; active: boolean; limit: number; selected: string[]; open: string[]; mapped: string | null; scroll: number } =
  { view: "list", filter: "all", query: "", active: false, limit: PAGE, selected: [], open: [], mapped: null, scroll: 0 };
let cached: Promise<LandingData> | null = null;
const load = () => cached ??= fetch("/data/business-change-landing.json", { cache: "no-cache" })
  .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json() as Promise<LandingData>; })
  .catch((error) => { cached = null; throw error; });

const number = (value: number, digits = 0) => Math.abs(value).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const minus = (value: number) => (value < 0 ? "−" : "");
const signed = (value: number, digits = 0) => `${value > 0 ? "+" : minus(value)}${number(value, digits)}`;
const crore = (value: number) => `${minus(value)}${number(value, Math.abs(value) < 100 ? 1 : 0)}`;
const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const scoreChange = (company: LandingCompany) => company.scores[2] - company.scores[1];
export const changeKind = (company: LandingCompany): Exclude<Filter, "all"> => scoreChange(company) >= 5 ? "up" : scoreChange(company) <= -5 ? "down" : "same";
export function changeText(company: LandingCompany) {
  const change = scoreChange(company);
  if (!change) return "no change";
  const points = Math.abs(change) === 1 ? "pt" : "pts";
  const kind = changeKind(company);
  return kind === "same" ? `${signed(change)} ${points}` : `${kind === "up" ? "▲" : "▼"} ${Math.abs(change)} ${points}`;
}

export function revenueText({ revenue: [before, now] }: LandingCompany) {
  const growth = (now / before - 1) * 100;
  if (growth >= 300) return `${number(now / before, 1)} times last year’s`;
  return Math.abs(growth) < 0.5 ? "flat" : `${growth > 0 ? "up" : "down"} ${number(growth)}%`;
}

export function profitText({ profit: [before, now] }: LandingCompany) {
  if (before < 0 && now >= 0) return "loss turned into profit";
  if (before >= 0 && now < 0) return "profit turned into loss";
  if (before < 0) return now > before ? "loss narrowed" : "loss widened";
  return Math.abs(now - before) <= before * 0.005 ? "profit flat" : now > before ? "profit up" : "profit down";
}

// A margin beyond 100% either way means revenue has almost disappeared, so the percentage says nothing useful.
const marginText = (value: number) => Math.abs(value) > 100 ? "not meaningful" : `${minus(value)}${number(value, 1)}%`;

function evidenceValue(value: number, unit: string) {
  if (unit === "percent") return marginText(value);
  if (unit === "INR crore") return `${minus(value)}₹${crore(Math.abs(value))}\u00a0cr`;
  return `${minus(value)}${number(value, Number.isInteger(value) ? 0 : Math.abs(value) < 1 ? 2 : Math.abs(value) < 100 ? 1 : 0)}${unitText(unit) && ` ${unitText(unit)}`}`;
}

const tone = { up: "up", down: "red", same: "" };
const priceText = (company: LandingCompany) => company.price === null ? "not shown" : `${signed(company.price)}%`;

function Figures({ company, data }: { company: LandingCompany; data: LandingData }) {
  const nifty = data.nifty500;
  const quarters: Array<[string, string[]]> = [["Business Change Score", company.scores.map(String)]];
  if (nifty && company.priceQuarters) quarters.push(["Share price in the quarter", company.priceQuarters.map((move) => `${signed(move, 1)}%`)], ["Nifty 500 in the quarter", nifty.quarters.map((move) => `${signed(move, 1)}%`)]);
  return <>
    <table className="figures">
      <thead><tr><th scope="col">Open a figure’s filing</th><th scope="col" className="r">A year ago</th><th scope="col" className="r">Latest</th></tr></thead>
      <tbody>{company.evidence.map((item, index) => <tr key={index}>
        <td><a href={item.url} target="_blank" rel="noopener noreferrer">{item.label}</a>{item.presentation && " (company presentation)"}{item.earlier && `. Earlier figure is for ${item.earlier}, not a year ago`}</td>
        <td className="r num">{evidenceValue(item.previous, item.unit)}</td><td className="r num">{evidenceValue(item.current, item.unit)}</td></tr>)}</tbody>
    </table>
    <table className="figures">
      <thead><tr><th scope="col">By quarter</th>{data.periods.map((period) => <th key={period} scope="col" className="r">{period}</th>)}</tr></thead>
      <tbody>{quarters.map(([label, values]) => <tr key={label}><td>{label}</td>{values.map((value, index) => <td key={index} className="r num">{value}</td>)}</tr>)}</tbody>
    </table>
    {nifty && company.priceNote && <p className="small" style={{ marginTop: 10 }}>Share price move not shown: {company.priceNote}.</p>}
  </>;
}

export default function BusinessChangeLanding({ onOpenReport, onDeepDive, onOpenRadar, onOpenLibrary, onOpenSectors, onOpenWatchList }: Props) {
  const [data, setData] = useState<LandingData | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState(session.view);
  const [filter, setFilter] = useState(session.filter);
  const [query, setQuery] = useState(session.query);
  const [active, setActive] = useState(session.active);
  const [limit, setLimit] = useState(session.limit);
  const [selected, setSelected] = useState(session.selected);
  const [open, setOpen] = useState(session.open);
  const [mapped, setMapped] = useState(session.mapped);
  const [message, setMessage] = useState("");

  const request = () => { setFailed(false); load().then(setData).catch(() => setFailed(true)); };
  useEffect(request, []);
  useEffect(() => { Object.assign(session, { view, filter, query, active, limit, selected, open, mapped }); }, [view, filter, query, active, limit, selected, open, mapped]);
  useEffect(() => {
    if (!data || !session.scroll) return;
    const top = session.scroll;
    session.scroll = 0;
    requestAnimationFrame(() => window.scrollTo({ top }));
  }, [data]);

  const companies = data?.companies ?? [];
  const base = useMemo(() => {
    const words = query.trim().toLowerCase();
    return companies.filter((company) => (!active || company.activelyTraded) && (!words || `${company.symbol} ${company.name}`.toLowerCase().includes(words)));
  }, [companies, query, active]);
  const matching = filter === "all" ? base : base.filter((company) => changeKind(company) === filter);
  const shown = matching.slice(0, limit);
  const onMap = matching.find((company) => company.symbol === mapped) ?? (matching.length === 1 ? matching[0] : null);
  const compared = selected.flatMap((symbol) => companies.find((company) => company.symbol === symbol) ?? []);
  const thin = companies.filter((company) => !company.activelyTraded).length;
  const nifty = data?.nifty500 ?? null;
  const leave = (go: () => void) => { session.scroll = window.scrollY; go(); };

  const toggleCompare = (company: LandingCompany) => {
    setMessage("");
    if (selected.includes(company.symbol)) setSelected(selected.filter((symbol) => symbol !== company.symbol));
    else if (selected.length >= 3) setMessage("Three is the limit. Untick one first.");
    else if (compared.some((other) => other.financial !== company.financial)) setMessage("Financial services companies can be compared only with each other.");
    else setSelected([...selected, company.symbol]);
  };
  const toggleOpen = (symbol: string) => setOpen(open.includes(symbol) ? open.filter((item) => item !== symbol) : [...open, symbol]);
  const actions = (company: LandingCompany) => <div className="act">
    <button type="button" className="primary" onClick={() => leave(() => onOpenReport(company.symbol))}>Full report</button>
    <DeepDiveButton type="button" className="link" onClick={() => leave(() => onDeepDive({ symbol: company.symbol, company_name: company.name, bms_status: "ready" }))}>Deep dive: bull and bear case</DeepDiveButton>
    <button type="button" className="link" onClick={() => leave(() => onOpenRadar(company.symbol))}>Price trend on the Radar</button>
  </div>;

  const compareRows: Array<[string, (company: LandingCompany) => ReactNode]> = [
    ["Business Change Score", (company) => <>{company.scores[2]} <span className={tone[changeKind(company)]}>({changeText(company)})</span></>],
    ["Revenue against a year ago", revenueText],
    ["Operating margin", (company) => company.margin.map(marginText).join(" to ")],
    ["Profit, ₹ crore", (company) => company.profit.map(crore).join(" to ")],
  ];
  if (nifty) compareRows.push(["Share price, three quarters", priceText]);
  const doors: Array<[string, string, () => void]> = [
    ["Momentum Radar", "See which share prices are strong or weak across NSE.", () => onOpenRadar()],
    ["Score library", "Search and filter every company we have scored, large ones too.", onOpenLibrary],
    ["Sectors", "See how groups of companies are moving.", onOpenSectors],
    ["Watch list", "Our dated test list, with its track record.", onOpenWatchList],
  ];

  return <main className="ledger">
    <div className="sheet">
      <h1>Which smaller companies are improving as businesses?</h1>
      <p className="lede">We study under-researched companies, meaning those outside NSE’s top 750, using their own filed results. Every figure links to its filing.</p>
      <p className="note">The score measures business results, not share prices. A rising score doesn’t mean the share price has risen or will rise.{thin > 0 && <> {thin} of these {companies.length} companies don’t pass our active trading test, so you may not be able to sell when you want to, or at the price you see.</>}</p>

      {failed && <p role="alert" className="section">The company list couldn’t be loaded. <button type="button" onClick={request} className="link">Try again</button></p>}
      {!data && !failed && <p className="section" role="status">Loading companies…</p>}

      {data && <>
        <div className="tools">
          <input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }} aria-label="Search companies" placeholder="Company name or NSE symbol" />
          <label><input type="checkbox" checked={active} onChange={(event) => { setActive(event.target.checked); setLimit(PAGE); }} /> Actively traded only</label>
        </div>
        <p className="small" style={{ marginTop: 14 }} aria-live="polite">{view === "list" ? `Showing ${shown.length} of ${matching.length} companies, A to Z.` : `Showing ${matching.length} companies.`} Results are for July to September 2026.{nifty && <> Share price moves cover the three quarters to {longDate(data.priceDates[data.priceDates.length - 1])}, when the Nifty 500 moved {signed(nifty.total, 1)}%.</>}</p>
        <div className="tabs">
          <div role="group" aria-label="How the business changed last quarter" style={{ display: "contents" }}>
            {filters.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => { setFilter(id); setLimit(PAGE); }}>{label} <span className="num">{id === "all" ? base.length : base.filter((company) => changeKind(company) === id).length}</span></button>)}
          </div>
          <div className="view" role="group" aria-label="Show companies as">
            <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>List</button>
            <button type="button" aria-pressed={view === "map"} onClick={() => setView("map")}>Map of all companies</button>
          </div>
        </div>

        {view === "map" ? <BusinessChangeMap companies={companies} matching={matching} selected={onMap} onSelect={setMapped}>
          {onMap ? <>
            <h3>{onMap.name}</h3>
            <p style={{ marginTop: 8 }}><span className="score num">{onMap.scores[2]}</span> <span className={`chg ${tone[changeKind(onMap)]}`}>{changeText(onMap)} since last quarter</span></p>
            <p style={{ margin: "4px 0 12px" }}>Revenue {revenueText(onMap)}, {profitText(onMap)}.{nifty && ` Share price ${priceText(onMap)}.`}{onMap.financial && " Financial services company."}</p>
            <Figures company={onMap} data={data} />
            {actions(onMap)}
            <p style={{ marginTop: 14 }}><label><input type="checkbox" checked={selected.includes(onMap.symbol)} onChange={() => toggleCompare(onMap)} /> Compare this company</label></p>
          </> : <>
            <h3>{matching.length ? "Tap any mark" : "No company matches"}</h3>
            <p style={{ marginTop: 8 }}>{matching.length ? "Each mark is one company. Further right means a higher score. Further up means a bigger rise since last quarter." : "Try a shorter name or clear a filter."}</p>
          </>}
        </BusinessChangeMap> : <div className="page">
          <table className="book">
            <thead><tr><th scope="col"><span className="sr-only">Compare</span></th><th scope="col">Company</th>
              <th scope="col" className="r wide">Revenue<br />a year ago, ₹ cr</th><th scope="col" className="r wide">Revenue<br />latest, ₹ cr</th>
              <th scope="col" className="r wide">Profit<br />a year ago, ₹ cr</th><th scope="col" className="r wide">Profit<br />latest, ₹ cr</th>
              {nifty && <th scope="col" className="r">Share<br />price</th>}<th scope="col" className="r">Business<br />Change Score</th><th scope="col">Since last<br />quarter</th></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td /><td colSpan={8}>No company matches. Try a shorter name or clear a filter.</td></tr>}
              {shown.map((company) => {
                const expanded = open.includes(company.symbol);
                return <Fragment key={company.symbol}>
                  <tr>
                    <td><input type="checkbox" checked={selected.includes(company.symbol)} onChange={() => toggleCompare(company)} aria-label={`Compare ${company.name}`} title="Tick to compare" /></td>
                    <td><button type="button" className="co" aria-expanded={expanded} onClick={() => toggleOpen(company.symbol)}>{company.name}</button>{company.financial && <span className="sub">Financial services</span>}</td>
                    <td className="r num wide">{crore(company.revenue[0])}</td><td className="r num wide">{crore(company.revenue[1])}</td>
                    {company.profit.map((value, index) => <td key={index} className={`r num wide ${value < 0 ? "red" : ""}`}>{crore(value)}</td>)}
                    {nifty && <td className="r num">{company.price === null ? <span title="Share price move not shown">–</span> : priceText(company)}</td>}
                    <td className="r num score">{company.scores[2]}</td>
                    <td className={`chg ${tone[changeKind(company)]}`}>{changeText(company)}</td>
                  </tr>
                  {expanded && <tr className="open"><td /><td colSpan={8}><Figures company={company} data={data} />
                    <p className="small" style={{ marginTop: 12, maxWidth: "75ch" }}>Points compare with last quarter; the figures compare with a year ago, so the two can move in different directions.{nifty && " A quarter’s results come out weeks after it ends, so the share price may move before or after them."}</p>
                    {actions(company)}</td></tr>}
                </Fragment>;
              })}
            </tbody>
          </table>
        </div>}
        {view === "list" && matching.length > limit && <p style={{ marginTop: 18 }}><button type="button" onClick={() => setLimit(limit + PAGE)} className="primary">Show {Math.min(PAGE, matching.length - limit)} more</button></p>}
        {message && <div role="status" className="toast">{message} <button type="button" onClick={() => setMessage("")} className="link" style={{ marginLeft: 10 }}>OK</button></div>}

        <section aria-labelledby="compare-title" className="section">
          <h2 id="compare-title">Compare side by side</h2>
          {compared.length === 0 ? <p style={{ marginTop: 8 }}>Tick up to three companies to compare them here.</p> : <>
            <div className="page" style={{ marginTop: 14, overflowX: "auto", padding: "6px 18px 16px" }}><table className="figures" style={{ maxWidth: "none", minWidth: compared.length > 1 ? 460 : undefined }}>
              <thead><tr><td />{compared.map((company) => <th key={company.symbol} scope="col" style={{ fontWeight: 600, fontSize: 18 }}>{company.name}</th>)}</tr></thead>
              <tbody>{compareRows.map(([label, cell]) => <tr key={label}><th scope="row">{label}</th>{compared.map((company) => <td key={company.symbol} className="num">{cell(company)}</td>)}</tr>)}</tbody>
            </table></div>
            <p style={{ marginTop: 12 }}><button type="button" onClick={() => setSelected([])} className="link">Clear comparison</button></p>
          </>}
        </section>

        <section aria-labelledby="more-title" className="section">
          <h2 id="more-title">Look further</h2>
          <div className="doors">{doors.map(([title, copy, go]) => <button key={title} type="button" onClick={() => leave(go)}><b>{title}</b>{copy}</button>)}</div>
        </section>

        <div className="section prose">
          <section aria-labelledby="how-title">
            <h2 id="how-title">How it works</h2>
            <p>The Business Change Score (BCS) runs from 0 to 100. It reads how four parts of a business changed against the same quarter a year ago: earnings, margins, execution (such as segment sales, volumes or orders) and balance sheet.</p>
            <ul>
              <li>“Improved” means the score rose 5 points or more since last quarter. “Weakened” means it fell 5 or more.</li>
              <li>A rule decides who appears: outside NSE’s top 750, with three quarters that can be compared and with revenue, profit and operating margin available. {companies.length} of the {data.scoredOutsideTop750} such companies we have scored pass. We haven’t counted how many analysts follow each one.</li>
              <li>The list is alphabetical. Nobody picks or ranks the companies.</li>
              <li>Profit is as reported, so one-off gains and losses are included. Losses are in red.</li>
              <li>Financial services companies are marked, and can be compared only with each other.</li>
            </ul>
          </section>
          <section aria-labelledby="wrong-title">
            <h2 id="wrong-title">What we got wrong</h2>
            <ul>
              <li>In one check of 676 stored figures, 100 were wrong. We corrected 50 and removed 50.</li>
              <li>Nine companies’ scores had used another company’s filing. We corrected them on 16 December 2026.</li>
              <li>We tested whether the score predicts share prices. In a first test on 545 companies over two quarters, prices had mostly moved by the time results were out, and the score gave no dependable signal after that.</li>
            </ul>
            <p>Mistakes may remain. Open the filing before relying on any figure.</p>
          </section>
        </div>
        <p className="small section" style={{ maxWidth: "85ch" }}>The author owns none of these {companies.length} companies (stated on 17 December 2026). Free research tool. Not SEBI-registered, and not investment advice. Results for July to September 2026 ({data.periods[2]}), from filings collected up to {longDate(data.informationCutoff)}. “Actively traded” uses trading data to {longDate(data.tradingDataTo)}.{nifty && <> Share price moves run from {longDate(data.priceDates[0])} to {longDate(data.priceDates[data.priceDates.length - 1])} and are worked out from Yahoo Finance prices, which may contain errors.</>}</p>
      </>}
    </div>
  </main>;
}
