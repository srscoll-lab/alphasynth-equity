import { useEffect, useState } from "react";
import { lifecycleDisplay } from "../lifecycle-copy";
import { loadResearchBatch, type ResearchBatch, type ResearchBatchCompany, type ResearchBatchFactor } from "../fcs-research-batch";
import { alignmentText, measureLabel, unitText, unusualEarlierPeriod } from "../measure-labels";

const FACTOR_NAMES: Record<string, string> = { earnings: "Earnings", economics: "Economics", execution: "Execution", balance_sheet: "Balance Sheet" };
const fmt = (value: number, unit: string) => {
  if (!Number.isFinite(value)) return "–";
  if (/percent/i.test(unit)) return `${value.toFixed(1)}%`;
  const plainCount = !unitText(unit);
  const digits = Math.abs(value) >= 1000 || (plainCount && (Number.isInteger(value) || Math.abs(value) >= 200)) ? 0 : Math.abs(value) < 1 && value !== 0 && !/INR/i.test(unit) ? 2 : 1;
  return `${value.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits })}${/INR crore/i.test(unit) ? " cr" : plainCount ? "" : ` ${unitText(unit)}`}`;
};
const change = (f: ResearchBatchFactor) => {
  if (/percent/i.test(f.unit)) return `${(f.current - f.previous) >= 0 ? "+" : ""}${(f.current - f.previous).toFixed(1)} pts`;
  if (!f.previous) return "–";
  const pct = ((f.current - f.previous) / Math.abs(f.previous)) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
};

/** Report for a company from the 26 Nov 2026 research batch (NSE XBRL). Reads the static batch file only. */
export default function ResearchBatchReport({ symbol }: { symbol: string }) {
  const [batch, setBatch] = useState<ResearchBatch | null | undefined>(undefined);
  useEffect(() => { let live = true; loadResearchBatch().then((b) => { if (live) setBatch(b); }); return () => { live = false; }; }, []);
  if (batch === undefined) return <p className="text-sm text-zinc-300">Loading research batch…</p>;
  const company: ResearchBatchCompany | undefined = batch?.companies.find((c) => c.symbol === symbol);
  if (!batch || !company) return <p className="text-sm text-amber-100">This company is not in the research batch.</p>;
  const life = lifecycleDisplay(company.lifecycle);
  const groups = ["earnings", "economics", "execution", "balance_sheet"].map((factor) => ({ factor, rows: company.factors.filter((f) => f.factor === factor) }));
  return <section className="rounded-lg border border-emerald-400/20 bg-app-surface p-5 md:p-7">
    <div className="text-xs font-black   text-emerald-300">Research batch{company.lane === "financials" ? " · Financials lane" : ""} · {company.fcsPeriod} · evidence as of {batch.informationCutoff}</div>
    <h1 className="mt-2 text-2xl font-semibold text-white md:text-3xl">{company.companyName} <span className="font-mono text-base text-zinc-400">{company.symbol}</span></h1>
    <div className="mt-5 grid gap-3 md:grid-cols-3">
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="text-xs   text-zinc-400">Business Change Score</div>
        <div className="mt-1 text-4xl font-semibold text-white">{company.fcsScore}</div>
        <div className="mt-1 text-xs text-zinc-400">{company.fcsPeriod} against a year earlier{company.factors.some(unusualEarlierPeriod) ? ". Some figures below use a different earlier date, shown beside each one" : ""}</div>
      </div>
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 md:col-span-2">
        <div className="text-xs   text-zinc-400">Lifecycle</div>
        <div className="mt-1 text-xl font-semibold text-emerald-100">{company.lifecycle ? life.label : "Not formed"}</div>
        <div className="mt-1 text-xs text-zinc-300">{company.lifecycle ? life.explanation : "Three comparable quarters with all four factors are not available yet."}</div>
        {company.checkpoints.length > 0 && <div className="mt-3 flex flex-wrap gap-2 text-xs text-zinc-200">
          {company.checkpoints.map((c) => <span key={c.period} className="rounded-lg border border-white/10 px-2 py-1">{c.period}: BCS {c.fcs}</span>)}
        </div>}
        {company.alignment && <div className="mt-2 text-xs text-zinc-400">Quarters compared like for like: {alignmentText(company.symbol, company.alignment.replace(/^aligned \(/, "").replace(/\)$/, ""), company.factors)}.</div>}
      </div>
    </div>
    {company.provisional && <p className="mt-4 text-xs leading-relaxed text-amber-100">Provisional score: we have not found an operating measure in this company's documents that compares fairly with a year earlier, so Execution is not scored. The BCS uses Earnings, Economics and Balance Sheet with their weights rescaled; it forms no lifecycle and should be read with more caution than a four-factor score.</p>}
    {company.lane === "financials" && <p className="mt-4 text-xs leading-relaxed text-amber-100">{company.financialKind === "fee_based"
      ? "Fee-based financial, scored on the standard measures. Shown in the Financials lane and not ranked against other companies."
      : company.financialKind === "insurer"
      ? "Scored on insurance measures: gross premium and profit; VNB margin and APE (new business) for life insurers, combined ratio (lower is better) and premium by line for general insurers; solvency ratio and net worth. Where a company moved to Ind AS 117 accounting, profit and net worth are compared only on the same basis. Shown in the Financials lane and not ranked against other companies."
      : company.financialKind === "holdco"
      ? "Holding company or financial conglomerate, scored on reported (look-through) results: total income and profit, profit margin, the share of associates' profit (holding companies) or business-segment revenue (conglomerates), and net worth. Market value of the holdings is not used. Shown in the Financials lane and not ranked against other companies."
      : "Scored on lender measures: net interest income and cost-to-income are computed from printed figures; asset quality is gross and net NPA %; the capital ratio is CET1 for banks. Lower NPA % and cost-to-income count as improvement. Shown in the Financials lane and not ranked against other companies."}</p>}
    <div className="mt-6 space-y-5">
      {groups.map(({ factor, rows }) => <div key={factor}>
        <h2 className="text-sm font-bold   text-cyan-100">{FACTOR_NAMES[factor]}</h2>
        {rows.length === 0 ? <p className="mt-1 text-xs text-zinc-400">No figure.</p> :
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[560px] table-fixed text-left text-xs text-zinc-200">
          <thead className="text-xs   text-zinc-500"><tr><th className="w-[30%] py-1 pr-3">Measure</th><th className="py-1 pr-3">Earlier</th><th className="py-1 pr-3">Latest</th><th className="py-1 pr-3">Change</th><th className="py-1">Source</th></tr></thead>
          <tbody>{rows.map((f, i) => <tr key={i} className="border-t border-white/5">
            <td className="py-1.5 pr-3">{measureLabel(company.symbol, f)}</td>
            <td className="py-1.5 pr-3">{fmt(f.previous, f.unit)} <span className="text-zinc-500">{f.previousPeriod}</span></td>
            <td className="py-1.5 pr-3">{fmt(f.current, f.unit)} <span className="text-zinc-500">{f.currentPeriod}</span></td>
            <td className="py-1.5 pr-3">{change(f)}</td>
            <td className="py-1.5">{f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="text-cyan-200 underline">{f.source}</a> : f.source}</td>
          </tr>)}</tbody>
        </table></div>}
      </div>)}
    </div>
    <p className="mt-6 text-xs leading-relaxed text-zinc-400">{batch.method.replace(/Fundamental Change Score/g, "Business Change Score").replace(/\bFCS\b/g, "BCS")}</p>
    <p className="mt-2 text-xs font-semibold leading-relaxed text-amber-100">{batch.disclaimer}</p>
  </section>;
}
