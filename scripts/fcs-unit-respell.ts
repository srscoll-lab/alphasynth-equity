// The scorer's allowed units, written the way the scorer spells them: same quantity, or an exact conversion (factor). Units with no
// equivalent on its list (sq ft, cubic metres, mmscm, barrels a day, litres a day) are left as they are and stay refused.
const UNIT: Record<string, [string, number]> = { mn: ["million units", 1], "million pieces": ["million units", 1], mu: ["million units", 1], lacs: ["million units", 0.1], "cr.": ["million units", 10],
  "'000 units": ["thousand units", 1], "#": ["units", 1], teus: ["units", 1], ton: ["tonnes", 1], tons: ["tonnes", 1], "metric tons": ["tonnes", 1], kg: ["tonnes", 0.001], kgs: ["tonnes", 0.001],
  "000 mts": ["kilotonnes", 1], "'000 t": ["kilotonnes", 1], "mt in 000s": ["kilotonnes", 1] };
const COUNT: Record<string, [string, number]> = { "#": ["count", 1], million: ["count", 1e6] };
export const respell = (c: any) => {
  const m = c.canonical_metric_id, k = String(c.canonical_unit || "").trim().toLowerCase();
  const u = ["sales_volume", "production_volume"].includes(m) ? UNIT[k] : m === "store_count" || (m === "customer_franchise" && !/consultation/i.test(c.current_source_locator?.quoted_label || "")) ? COUNT[k] : null;
  if (!u) return;
  for (const f of ["previous_canonical_value", "current_canonical_value", "previous_raw_value", "current_raw_value"]) c[f] = Number((Number(c[f]) * u[1]).toPrecision(12));
  c.unit_note = `printed unit "${c.canonical_unit}" written as "${u[0]}"${u[1] === 1 ? "" : `, values x ${u[1]}`}`; for (const f of ["canonical_unit", "previous_raw_unit", "current_raw_unit"]) c[f] = u[0];
};
