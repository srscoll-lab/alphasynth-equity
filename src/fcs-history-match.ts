/**
 * Local bulk re-reads of earlier quarters (16 Dec 2026): the same measure written another way.
 * Units: one physical quantity at another scale (tonnes / kilotonnes / million tonnes; count / thousand / million).
 * Basis: "consolidated_segment" is consolidated, and a basis the document does not state may stand beside a consolidated one.
 * Standalone against consolidated, and IFRS against Ind AS, stay different.
 */
import { segmentTokens } from "./fcs-segment-alignment.ts";
const MASS: Record<string, number> = { kg: 0.001, kgs: 0.001, ton: 1, tons: 1, tonne: 1, tonnes: 1, "metric tons": 1, "metric tonnes": 1, "k ton": 1e3, "k tons": 1e3, kt: 1e3, kilotonnes: 1e3, "'000 tonnes": 1e3, "000 mts": 1e3, "'000 mt": 1e3, "lac tonnes": 1e5, "lakh tonnes": 1e5, "million tonnes": 1e6, mmt: 1e6, mnt: 1e6 };
const COUNT: Record<string, number> = { count: 1, units: 1, "#": 1, "'000s": 1e3, "'000": 1e3, "thousand units": 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lacs: 1e5, mn: 1e6, million: 1e6, "million units": 1e6, "million customers": 1e6, "million pieces": 1e6, millions: 1e6, crore: 1e7 };
const RUPEE: Record<string, number> = { "inr crore": 1e7, "inr lakh": 1e5, "inr million": 1e6, "inr billion": 1e9 };
export function unitScale(unit: string): { family: string; scale: number } | null {
  const k = String(unit || "").trim().toLowerCase().replace(/\s+/g, " ");
  for (const [family, map] of [["mass", MASS], ["count", COUNT], ["rupee", RUPEE]] as const) if (k in map) return { family, scale: map[k] };
  return null;
}
export function sameUnitFamily(a: string, b: string): boolean { const x = unitScale(a), y = unitScale(b); return Boolean(x && y && x.family === y.family); }
const UNSTATED = new Set(["not_applicable", "provider_reported_basis", "issuer_defined_segment_basis", ""]);
const basisKey = (b: string) => String(b || "").trim().toLowerCase().replace(/_ind_as$/, "").replace(/^consolidated_segment$/, "consolidated").replace(/^standalone_segment$/, "standalone");
export function sameBasis(a: string, b: string): boolean {
  const x = basisKey(a), y = basisKey(b); if (x === y) return true;
  const open = (k: string) => k === "consolidated" || UNSTATED.has(k);
  return open(x) && open(y);
}
/** Writes an earlier quarter's row in September's unit and basis label, with a note. Values are only rescaled. */
const ACCEPTED = new Set(["tonnes", "kilotonnes", "million tonnes", "units", "thousand units", "million units", "count", "million customers", "INR crore", "INR million", "INR billion", "INR lakh"]);
const write = (c: any, unit: string, f: number) => {
  for (const k of ["previous_canonical_value", "current_canonical_value", "previous_raw_value", "current_raw_value"]) c[k] = Number((Number(c[k]) * f).toPrecision(12));
  c.unit_note = `${c.unit_note ? c.unit_note + "; " : ""}printed unit "${c.canonical_unit}" written as "${unit}", values x ${f}`; c.unit_factor = (c.unit_factor || 1) * f;
  for (const k of ["canonical_unit", "previous_raw_unit", "current_raw_unit"]) c[k] = unit;
};
const stem = (label: string) => segmentTokens(label).map((w) => w.replace(/s$/, "")).sort().join(" ");
export function conformRow(c: any, latest: any[]): void {
  // Spellings the scorer refuses ("millions", "'000 mt"), then September's own scale, then its segment name where only a plural differs.
  const volume = ["sales_volume", "production_volume"].includes(c.canonical_metric_id), scale = unitScale(c.canonical_unit);
  if (scale && !ACCEPTED.has(c.canonical_unit)) { const to = scale.family === "mass" ? ["tonnes", 1] : scale.family === "count" ? (volume ? ["million units", 1e6] : ["count", 1]) : null; if (to) write(c, to[0] as string, scale.scale / (to[1] as number)); }
  if (c.canonical_metric_id === "segment_revenue") { const name = (x: any) => String(x.source_metric_label || x.current_source_locator?.quoted_label || "").split(" — ")[0]; const t = latest.find((x) => x.canonical_metric_id === "segment_revenue" && stem(name(x)) && stem(name(x)) === stem(name(c)));
    if (t && name(t) !== name(c)) { c.label_note = `printed as "${name(c)}"`; c.source_metric_label = name(t); if (c.current_source_locator) c.current_source_locator = { ...c.current_source_locator, printed_label: c.current_source_locator.quoted_label, quoted_label: name(t) }; } }
  const same = latest.filter((x) => x.canonical_metric_id === c.canonical_metric_id && x.comparison_basis === c.comparison_basis); if (!same.length) return;
  if (!same.some((x) => x.canonical_unit === c.canonical_unit)) { const t = same.find((x) => ACCEPTED.has(x.canonical_unit) && sameUnitFamily(x.canonical_unit, c.canonical_unit)); if (t) {
    const f = unitScale(c.canonical_unit)!.scale / unitScale(t.canonical_unit)!.scale;
    write(c, t.canonical_unit, f); } }
  if (!same.some((x) => x.current_consolidation_basis === c.current_consolidation_basis)) { const t = same.find((x) => sameBasis(x.current_consolidation_basis, c.current_consolidation_basis)); if (t) {
    c.basis_note = `basis "${c.current_consolidation_basis}" written as "${t.current_consolidation_basis}"`; c.current_consolidation_basis = t.current_consolidation_basis; c.previous_consolidation_basis = t.previous_consolidation_basis; } }
}
