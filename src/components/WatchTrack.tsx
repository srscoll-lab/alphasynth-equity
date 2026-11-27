import { useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { benchmarkReturn, cohortStats, fmtDate, pct, routeLabel, seriesReturn, watchCohort } from "./watchlistStats";

type Props = { onBack: () => void; onOpenFcsCohort: () => void };

export default function WatchTrack({ onBack, onOpenFcsCohort }: Props) {
  const [sort, setSort] = useState<"excess" | "focus">("focus");
  const s = cohortStats();
  const bench = benchmarkReturn();
  const rows = useMemo(() => {
    const r = watchCohort.companies.map((c) => {
      const ret = seriesReturn(c.symbol);
      return { c, ret, excess: ret !== null && bench !== null ? ret - bench : null };
    });
    return sort === "excess"
      ? r.sort((a, b) => (b.excess ?? -9) - (a.excess ?? -9))
      : r.sort((a, b) => (a.c.focus_rank ?? 99) - (b.c.focus_rank ?? 99) || b.c.momentum_12_1 - a.c.momentum_12_1);
  }, [sort, bench]);
  const mark = watchCohort.successMark;
  const progress = Math.min(1, s.sessions / s.horizon);

  return (
    <main className="min-h-screen bg-app-bg pt-24 pb-16 px-4 md:px-6 text-zinc-100">
      <div className="mx-auto max-w-6xl">
        <button type="button" onClick={onBack} className="mb-6 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-zinc-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back to the watch list
        </button>
        <div className="text-[10px] font-black uppercase tracking-[0.22em] text-teal-300">Track record · Cohort {watchCohort.cohortId}</div>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white md:text-4xl">Is the list actually working? We will find out in public.</h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-zinc-400">
          The list was frozen on {fmtDate(watchCohort.signalDate)}. Nothing is added, removed or re-ranked afterwards. Each stock is compared with the {watchCohort.benchmarkName} and with
          {" "}{watchCohort.control.length} randomly drawn stocks of similar liquidity (fixed draw, seed {watchCohort.controlSeed}). Prices are adjusted for splits and dividends.
        </p>

        <section className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="text-lg font-semibold text-white">{s.sessions} trading days in, of about {s.horizon}</div>
            <div className="text-xs text-zinc-500">Latest prices: {fmtDate(watchCohort.asOfDate)}</div>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-teal-300" style={{ width: `${Math.max(1, progress * 100)}%` }} /></div>
          {s.early && <p className="mt-3 text-sm text-amber-200">Under 60 trading days: the numbers below are shown for completeness and mean nothing yet.</p>}
        </section>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["List, median", pct(s.listMed)],
            ["Random stocks, median", pct(s.ctrlMed)],
            [watchCohort.benchmarkName, pct(s.bench)],
            ["Beating the index", s.shareBeating === null ? "–" : `${Math.round(s.shareBeating * 100)}%`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <div className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">{k}</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums text-white">{v}</div>
            </div>
          ))}
        </div>

        <section className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm leading-relaxed text-zinc-300">
          <div className="text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">The pass mark, fixed in advance</div>
          <p className="mt-2">
            After {mark.afterMonths} months the list passes only if its median return beats the random stocks' by at least {mark.medianExcessOverRandomPts} points <em>and</em> at least {mark.shareBeatingIndexPct}% of its stocks beat the {watchCohort.benchmarkName}.
            If it misses, we report that it did not work, and we do not change the rules to rescue it.
          </p>
        </section>

        <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold text-white">Every stock on the list</h2>
            <div className="inline-flex rounded-xl border border-white/10 bg-black/20 p-1">
              {([["focus", "Focus first"], ["excess", "Best vs index"]] as const).map(([k, label]) => (
                <button key={k} type="button" onClick={() => setSort(k)} aria-pressed={sort === k}
                  className={`rounded-lg px-3 py-2 text-[10px] font-black uppercase tracking-[0.1em] ${sort === k ? "bg-teal-300/15 text-teal-100" : "text-zinc-400 hover:text-white"}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-white/[0.04] text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                <tr><th className="px-4 py-3">Company</th><th className="px-4 py-3">Signal</th><th className="px-4 py-3 text-right">Since freeze</th><th className="px-4 py-3 text-right">vs {watchCohort.benchmarkName}</th></tr>
              </thead>
              <tbody>
                {rows.map(({ c, ret, excess }) => (
                  <tr key={c.symbol} className="border-t border-white/5">
                    <td className="px-4 py-3"><span className="font-semibold text-white">{c.symbol}</span>{c.focus_rank ? <span className="ml-2 rounded bg-amber-300/15 px-1.5 py-0.5 text-[9px] font-black uppercase text-amber-200">Focus</span> : null}<div className="text-xs text-zinc-500">{c.name}</div></td>
                    <td className="px-4 py-3 text-zinc-300">{routeLabel(c.route)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-200">{pct(ret)}</td>
                    <td className={`px-4 py-3 text-right tabular-nums ${excess === null ? "text-zinc-500" : excess >= 0 ? "text-teal-300" : "text-rose-300"}`}>{pct(excess)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <p className="max-w-xl text-sm text-zinc-400">The earlier record of 25 large companies from the Fundamental Change (FCS) work is kept exactly as it was frozen on 25 Aug 2026.</p>
          <button type="button" onClick={onOpenFcsCohort} className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-[10px] font-black uppercase tracking-[0.14em] text-zinc-200 hover:bg-white/[0.08]">View the FCS record</button>
        </section>

        <p className="mt-8 text-xs leading-relaxed text-zinc-500">AlphaSynth is not SEBI-registered. Research tool only, not investment advice. Past results do not guarantee future returns.</p>
      </div>
    </main>
  );
}
