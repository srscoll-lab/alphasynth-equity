import { DEEP_DIVE_ON } from "../deep-dive-access";
import { useMemo, useState } from "react";
import { ArrowRight, Search, ShieldAlert } from "lucide-react";
import { cohortStats, currentList, fmtDate, pct, routeLabel, watchCohort, type WatchCompany } from "./watchlistStats";
import { radarReadingLabel, type RadarReading } from "../radar-states";
import { useRadarStates } from "../use-radar-states";

type Props = {
  onOpenTrack: () => void;
  onOpenRadar: (symbol?: string) => void;
  onDeepDive: (company: { symbol: string; company_name: string; bms_status: "ready" | "fcs_ready" | "processing" | "not_requested" }) => void;
};

const bandOf = (c: WatchCompany) => (c.category === "Large Cap" ? "Large" : c.category === "Mid Cap" ? "Mid" : "Small");
const crore = (x: number) => (x >= 1000 ? `₹${(x / 1000).toFixed(1)}k cr` : `₹${Math.round(x)} cr`);

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-app-surface p-5">
      <div className="text-xs font-black   text-zinc-500">{label}</div>
      <div className="mt-2 text-3xl font-semibold tracking-tight text-white">{value}</div>
      <div className="mt-1 text-xs leading-relaxed text-zinc-400">{note}</div>
    </div>
  );
}

export default function WatchList({ onOpenTrack, onOpenRadar, onDeepDive }: Props) {
  const [query, setQuery] = useState("");
  const [route, setRoute] = useState<"all" | "S1-B" | "T1" | "D1" | "V1">("all");
  const [radarOnly, setRadarOnly] = useState(false);
  // Radar labels are today's reading. The stored ones (list date) are used only if the live reading cannot be loaded, and are then dated.
  const radar = useRadarStates();
  const readings = useMemo(() => new Map<string, RadarReading | null>(currentList.companies.map((c) => [c.symbol,
    typeof radar === "object" ? radar.states[c.symbol] ?? null : c.radar_state ? { state: c.radar_state, eligible: c.radar_eligible } : null])), [radar]);
  const radarDate = typeof radar === "object" ? radar.as_of_date : currentList.radarAsOf;
  const stats = cohortStats();
  const focus = useMemo(
    () => currentList.companies.filter((c) => c.focus_rank).sort((a, b) => (a.focus_rank ?? 0) - (b.focus_rank ?? 0)),
    [],
  );
  const rows = useMemo(
    () =>
      currentList.companies.filter((c) => {
        if (route !== "all" && !c.route.split("+").includes(route)) return false;
        if (radarOnly && !readings.get(c.symbol)?.eligible) return false;
        const q = query.trim().toLowerCase();
        return !q || c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.sector.toLowerCase().includes(q);
      }),
    [query, route, radarOnly, readings],
  );
  const radarCount = currentList.companies.filter((c) => readings.get(c.symbol)?.eligible).length;
  const addedCount = currentList.companies.filter((c) => !c.in_frozen_cohort).length;
  const open = (c: { symbol: string; name: string }) => DEEP_DIVE_ON ? onDeepDive({ symbol: c.symbol, company_name: c.name, bms_status: "not_requested" }) : onOpenRadar(c.symbol);

  return (
    <main className="min-h-screen bg-app-bg pt-24 pb-16 px-4 md:px-6 text-zinc-100">
      <div className="mx-auto max-w-6xl">
        <div className="inline-flex items-center gap-2 text-xs font-black   text-teal-300">
          Research watch list · Beta · List of {fmtDate(currentList.listDate)}
        </div>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white md:text-5xl">
          Stocks that look like past multibaggers, after their business has started to change.
        </h1>
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-zinc-400">
          Each stock is in the top fifth for price momentum and also shows a business-change signal in its latest annual results, or a cheap start. In
          our test of 122 past companies this combination was about {watchCohort.study.lift.toFixed(1)}× as likely to find a big winner as chance. It is
          confirmation, not early warning, and it says nothing certain about any single stock.
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="On the list" value={String(currentList.companies.length)} note={addedCount ? `passed momentum and a change signal. ${addedCount} added after the 6 Nov freeze` : "passed price momentum and a change signal"} />
          <Metric label="Focus list" value={String(focus.length)} note="a tighter pick. Untested ranking" />
          <Metric label="Market state" value={watchCohort.marketState.mf2 === "OFF" ? "Cautious" : "Supportive"} note="Nifty 500 vs its 20-week average. Information only" />
          <Metric label="Past test" value={`${watchCohort.study.lift.toFixed(1)}×`} note={`vs ${watchCohort.study.momentumLift.toFixed(1)}× for momentum alone`} />
        </div>

        <section className="mt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold text-white">Focus {focus.length}</h2>
            <span className="rounded-lg border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-xs font-black   text-amber-200">
              Untested ranking · tracked against the full list
            </span>
          </div>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-app-surface text-xs   text-zinc-500">
                <tr><th className="px-4 py-3">#</th><th className="px-4 py-3">Company</th><th className="px-4 py-3">Why it is here</th><th className="px-4 py-3">Sector</th><th className="px-4 py-3 text-right">12-1 month</th></tr>
              </thead>
              <tbody>
                {focus.map((c) => (
                  <tr key={c.symbol} onClick={() => open(c)} className="cursor-pointer border-t border-white/5 hover:bg-white/[0.04]">
                    <td className="px-4 py-3 text-zinc-500">{c.focus_rank}</td>
                    <td className="px-4 py-3"><div className="font-semibold text-white">{c.symbol}</div><div className="text-xs text-zinc-500">{c.name} · {bandOf(c)} · {crore(c.mcap_cr)}</div></td>
                    <td className="px-4 py-3 text-zinc-300">{routeLabel(c.route)}</td>
                    <td className="px-4 py-3 text-zinc-400">{c.sector || "–"}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-200">{pct(c.momentum_12_1, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-10 rounded-2xl border border-white/10 bg-app-surface p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black   text-zinc-500">Live track record</div>
              <div className="mt-1 text-lg font-semibold text-white">{stats.sessions} trading days in, of about {stats.horizon}</div>
              <p className="mt-1 max-w-xl text-sm text-zinc-400">
                {stats.early
                  ? "Far too early to read anything. It follows the 100 stocks frozen on 6 Nov. The first honest check is after three months (early February 2027); the verdict after twelve."
                  : `List median ${pct(stats.listMed)} vs random stocks ${pct(stats.ctrlMed)} and Nifty 500 ${pct(stats.bench)}.`}
              </p>
            </div>
            <button type="button" onClick={onOpenTrack} className="inline-flex items-center gap-2 rounded-xl border border-teal-300/30 bg-teal-300/10 px-4 py-3 text-xs font-black   text-teal-100 hover:bg-teal-300/[0.16]">
              Open track record <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-semibold text-white">Full list</h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search company or sector" aria-label="Search the list"
                className="w-64 rounded-xl border border-white/10 bg-app-surface py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 focus:border-teal-300/40 focus:outline-none" />
            </label>
            {([["all", "All"], ["S1-B", "Sales & profit up"], ["T1", "Loss to profit"], ["D1", "Debt cut"], ["V1", "Cheap start"]] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setRoute(k)} aria-pressed={route === k}
                className={`rounded-lg px-3 py-2 text-xs font-black   transition ${route === k ? "bg-teal-300/15 text-teal-100" : "text-zinc-400 hover:text-white"}`}>{label}</button>
            ))}
            <button type="button" onClick={() => setRadarOnly((v) => !v)} aria-pressed={radarOnly}
              className={`rounded-lg px-3 py-2 text-xs font-black   transition ${radarOnly ? "bg-cyan-300/15 text-cyan-100" : "text-zinc-400 hover:text-white"}`}>
              Prioritised by the Radar{radar === "loading" ? "" : ` (${radarCount})`}
            </button>
          </div>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-app-surface text-xs   text-zinc-500">
                <tr><th className="px-4 py-3">Company</th><th className="px-4 py-3">Signal</th><th className="px-4 py-3">Sector</th><th className="px-4 py-3">Radar{radar === "loading" ? "" : <span className="block normal-case tracking-normal">{fmtDate(radarDate)}</span>}</th><th className="px-4 py-3 text-right">12-1 month</th></tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.symbol} onClick={() => open(c)} className="cursor-pointer border-t border-white/5 hover:bg-white/[0.04]">
                    <td className="px-4 py-3"><div className="font-semibold text-white">{c.symbol}{c.focus_rank ? <span className="ml-2 rounded bg-amber-300/15 px-1.5 py-0.5 text-xs font-black  text-amber-200">Focus</span> : null}</div><div className="text-xs text-zinc-500">{c.name} · {bandOf(c)} · {crore(c.mcap_cr)}</div></td>
                    <td className="px-4 py-3 text-zinc-300">{routeLabel(c.route)}</td>
                    <td className="px-4 py-3 text-zinc-400">{c.sector || "–"}</td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={(e) => { e.stopPropagation(); onOpenRadar(c.symbol); }} className={`rounded-md px-2 py-1 text-xs font-black   ${readings.get(c.symbol)?.eligible ? "bg-cyan-300/15 text-cyan-100" : "bg-white/5 text-zinc-500"}`}>
                        {radar === "loading" ? "Loading…" : radarReadingLabel(readings.get(c.symbol))}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-200">{pct(c.momentum_12_1, 0)}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-zinc-500">No stocks match.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-zinc-500">
            {radar === "unavailable" && <span className="text-amber-200">Today's Radar reading could not be loaded, so these labels are from {fmtDate(radarDate)}. </span>}
            "Radar" shows where the Momentum Radar places each stock on the date shown; "held back" means an uptrend that does not pass the Radar's trading, stretch or data checks. The 12-1 month figures come from the watch list and do not update daily. The Radar and this list use different rules and often disagree; the track record will show whether the Radar's state adds anything.
          </p>
        </section>

        <footer className="mt-12 flex items-start gap-3 rounded-2xl border border-white/10 bg-app-surface p-4 text-xs leading-relaxed text-zinc-400">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <p>
            AlphaSynth is not SEBI-registered. This is a research tool only: a watch list built from past patterns, not investment advice, not a recommendation to buy or sell, and not a prediction for any company. Past results do not
            guarantee future returns. The Focus list ranking has not been tested.
          </p>
        </footer>
      </div>
    </main>
  );
}
