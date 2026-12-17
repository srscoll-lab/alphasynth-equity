/**
 * Small Momentum Radar reading for screens that need only each company's latest state and scores (the watch list and the
 * FCS Library). The full daily snapshot is several megabytes; this is served by /api/bms/momentum-radar/states.
 */
export const radarStateLabel: Record<string, string> = {
  DORMANT: "No Directional Setup",
  STARTING: "Early Uptrend",
  CONFIRMED: "Established Uptrend",
  EXTENDED: "Stretched Uptrend",
  DETERIORATING: "Negative Direction",
  INSUFFICIENT_HISTORY: "Insufficient History",
};

export type PriceBreak = { date: string; change: number };
export type RadarReading = {
  state: string; eligible: boolean; score?: number | null; vsUniverse?: number | null; vsSector?: number | null;
  asOf?: string | null; sector?: string | null; segment?: string | null; priceBreak?: PriceBreak | null;
};
export type RadarStates = { as_of_date: string; runtime_source: string; states: Record<string, RadarReading> };

type RadarPayload = {
  runtime_source?: string;
  market_data: { as_of_date: string };
  companies: Array<{
    symbol: string; former_symbol?: string; radar_state?: string | null; selection_gate?: { eligible?: boolean }; experimental_rank_score?: number | null;
    relative_strength_to_universe?: number | null; relative_strength_to_sector?: number | null; as_of_date?: string | null;
    market_cap_segment?: { label?: string; industry?: string | null }; price_break?: PriceBreak | null;
  }>;
};

export function buildRadarStates(payload: RadarPayload): RadarStates {
  return {
    as_of_date: payload.market_data.as_of_date,
    runtime_source: payload.runtime_source ?? "unknown",
    states: Object.fromEntries(payload.companies.filter((company) => company.radar_state).flatMap((company) => {
      const reading: RadarReading = {
        state: company.radar_state!, eligible: company.selection_gate?.eligible === true, score: company.experimental_rank_score ?? null,
        vsUniverse: company.relative_strength_to_universe ?? null, vsSector: company.relative_strength_to_sector ?? null,
        asOf: company.as_of_date ?? null, sector: company.market_cap_segment?.industry ?? null, segment: company.market_cap_segment?.label ?? null,
        priceBreak: company.price_break ?? null,
      };
      // Reports filed under an earlier NSE symbol find the same reading.
      return [...(company.former_symbol ? [[company.former_symbol, reading] as const] : []), [company.symbol, reading] as const];
    })),
  };
}

/** "held back" only where it says something: an uptrend that does not pass the Radar's own liquidity, stretch or data checks. */
export function radarReadingLabel(reading: RadarReading | null | undefined): string {
  if (!reading) return "Not scored";
  const label = radarStateLabel[reading.state] ?? reading.state;
  return !reading.eligible && ["STARTING", "CONFIRMED", "EXTENDED"].includes(reading.state) ? `${label} · held back` : label;
}

/** A one-day move too large for normal trading. The cause is not known from prices alone, so it is described, not explained. */
export function priceBreakNote(priceBreak: PriceBreak): string {
  const date = new Date(`${priceBreak.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return `The price series ${priceBreak.change < 0 ? "drops" : "jumps"} ${Math.abs(priceBreak.change * 100).toFixed(0)}% in one day (${date}). This may be a demerger, bonus or split rather than a real move, so trend readings may be wrong.`;
}

type RadarColumns = {
  symbol: string; sector: string; capSegment: string; momentumState: string; momentumScore: number | null; momentumAsOf: string;
  universeRelativeStrength: number | null; sectorRelativeStrength: number | null;
};
/** Put the latest Radar reading into library records. FCS fields are never touched; without a live reading the stored values stay. */
export function withRadarReadings<T extends RadarColumns>(records: T[], radar: RadarStates | null): T[] {
  if (!radar) return records;
  return records.map((record) => {
    const reading = radar.states[record.symbol];
    if (!reading || reading.score === undefined) return record;
    return {
      ...record, momentumState: reading.state, momentumScore: reading.score, momentumAsOf: reading.asOf ?? radar.as_of_date,
      universeRelativeStrength: reading.vsUniverse ?? null, sectorRelativeStrength: reading.vsSector ?? null,
      sector: reading.sector ?? record.sector, capSegment: reading.segment ?? record.capSegment,
    };
  });
}
