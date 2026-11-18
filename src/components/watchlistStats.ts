import cohort from "../data/watchlistCohort002.json";
import current from "../data/watchlistCurrent.json";

/** Frozen Cohort 002 (never changes) and the CURRENT list (follows the monthly snapshot). */
export type WatchCompany = (typeof current.companies)[number];
export const watchCohort = cohort;
export const currentList = current;

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Return since the freeze, from the same adjusted series (index 0 = entry). */
export function seriesReturn(symbol: string): number | null {
  const p = (cohort.prices as Record<string, number[]>)[symbol];
  if (!p || p.length < 2 || !p[0]) return null;
  return p[p.length - 1] / p[0] - 1;
}

export function benchmarkReturn(): number | null {
  const b = cohort.benchmark;
  if (b.length < 2) return null;
  return b[b.length - 1] / b[0] - 1;
}

export function cohortStats() {
  const bench = benchmarkReturn();
  const listRet = cohort.companies.map((c) => seriesReturn(c.symbol)).filter((x): x is number => x !== null);
  const ctrlRet = cohort.control.map((c) => seriesReturn(c.symbol)).filter((x): x is number => x !== null);
  const listMed = median(listRet);
  const ctrlMed = median(ctrlRet);
  const beat = bench === null ? null : listRet.filter((r) => r > bench).length;
  const sessions = cohort.forwardSessionsObserved;
  return {
    sessions,
    horizon: cohort.horizonSessions,
    bench,
    listMed,
    ctrlMed,
    nList: listRet.length,
    nCtrl: ctrlRet.length,
    medianExcess: listMed !== null && bench !== null ? listMed - bench : null,
    medianOverRandom: listMed !== null && ctrlMed !== null ? listMed - ctrlMed : null,
    shareBeating: beat !== null && listRet.length ? beat / listRet.length : null,
    early: sessions < 60,
  };
}

export const pct = (x: number | null | undefined, digits = 1) =>
  x === null || x === undefined ? "–" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(digits)}%`;

export const routeLabel = (route: string) =>
  route
    .split("+")
    .map((r) => (r === "V1" ? "Cheap start" : r === "S1-B" ? "Sales & profit up" : r === "T1" ? "Loss to profit" : r === "D1" ? "Debt cut" : r))
    .join(" + ");

export const fmtDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
