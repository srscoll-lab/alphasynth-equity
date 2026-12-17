/**
 * The FCS library exactly as the Fundamental Change Library screen shows it: built-in records, live publications and the
 * research batch, with earlier-method lenders hidden. Used by the Radar, Sector Lens and featured cards, so a company
 * never reads "No FCS report yet" on one screen while another shows its score.
 */
import { useEffect, useMemo, useState } from "react";
import { currentSymbol, fundamentalChangeLibrary, onDemandLibraryRecord, researchBatchLibraryRecord, withoutEarlierMethodLenders, type FundamentalChangeRecord } from "./data/fundamentalChangeLibrary";
import { mergeFcsPublications, type FcsPublicationSummary } from "./fcs-publications";
import { loadResearchBatch, mergeResearchBatch, type ResearchBatch } from "./fcs-research-batch";

export function buildFcsLibrary(publications: FcsPublicationSummary[], batch: ResearchBatch | null): FundamentalChangeRecord[] {
  return withoutEarlierMethodLenders(mergeResearchBatch(
    mergeFcsPublications(fundamentalChangeLibrary, publications, onDemandLibraryRecord), batch, researchBatchLibraryRecord));
}

/** "loading" until the batch file answers; "unavailable" if it could not be read (then a missing score is not proof of no report). */
export type FcsLibraryStatus = "loading" | "ready" | "unavailable";

export function useFcsLibrary() {
  const [publications, setPublications] = useState<FcsPublicationSummary[]>([]);
  const [batch, setBatch] = useState<ResearchBatch | null>(null);
  const [status, setStatus] = useState<FcsLibraryStatus>("loading");
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    loadResearchBatch().then((data) => { if (live) { setBatch(data); setStatus(data ? "ready" : "unavailable"); } });
    fetch("/api/bms/fundamental-review/publications", { cache: "no-store", signal: controller.signal })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => { if (live && Array.isArray(payload?.publications)) setPublications(payload.publications); })
      .catch(() => undefined);
    return () => { live = false; controller.abort(); };
  }, []);
  const library = useMemo(() => buildFcsLibrary(publications, batch), [publications, batch]);
  const bySymbol = useMemo(() => new Map(library.flatMap((record) => [[currentSymbol(record.symbol), record], [record.symbol, record]] as const)), [library]);
  return { library, bySymbol, status };
}
