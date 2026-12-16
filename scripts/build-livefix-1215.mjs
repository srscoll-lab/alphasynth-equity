// 15 Dec 2026: corrected evidence for the live companies whose Execution came from another company's NSE filing, plus
// NEPHROPLUS/AEQUS margins. Originals stay in their stages; this set is read first by build-fcs-research-batch.ts.
import fs from "node:fs";
import { LIVE, correct } from "./pdf-corrections-1215.mjs";
const R = (f) => JSON.parse(fs.readFileSync(f, "utf8")), O = "output/fcs-livefix-1215";
const key = (u) => decodeURIComponent(String(u).split("/").pop()).toLowerCase();
const own = (s) => { const f = `output/nse-announcements-cache/${s}.json`; return fs.existsSync(f) ? new Set(R(f).map((r) => key(r.url))) : null; };
const X = { a: ["tmp-477-q0", "fcs-xbrl-477/q1", "fcs-xbrl-477/q2", "fcs-web-477-q0", "fcs-nse-pres-477q1", "fcs-nse-pres-477q2"],
  f: ["tmp-fin-q0", "fcs-xbrl-fin/q1", "fcs-xbrl-fin/q2", "fcs-web-fin-q0", "fcs-web-fin-q1", "fcs-web-fin-q2"],
  w: ["fcs-xbrl-watchlist/q0", "fcs-xbrl-watchlist/q1", "fcs-xbrl-watchlist/q2", "fcs-nse-pres-q0", "fcs-nse-pres-q1", "fcs-nse-pres-q2"],
  m: ["fcs-xbrl-micro/q0", "fcs-xbrl-micro/q1", "fcs-xbrl-micro/q2", "fcs-nse-pres-micro-q0", "fcs-nse-pres-micro-q1", "fcs-nse-pres-micro-q2"] };
X.r = ["fcs-xbrl-rest200/q0", "fcs-xbrl-rest200/q1", "fcs-xbrl-rest200/q2", "fcs-web-rest200-q0", "fcs-web-rest200-q1", "fcs-web-rest200-q2"];
X.p = ["fcs-xbrl-local/q0", null, null, "fcs-phase-a-guidance-40", null, null];
X.n = ["fcs-xbrl-fin4/q0", "fcs-xbrl-fin4/q1", "fcs-xbrl-fin4/q2", "fcs-nse-pres-fin4-q0", "fcs-nse-pres-fin4-q1", "fcs-nse-pres-fin4-q2"];
X.d = ["fcs-xbrl-fin250/q0", "fcs-xbrl-fin250/q1", "fcs-xbrl-fin250/q2", "fcs-web-rest200-q0", "fcs-web-rest200-q1", "fcs-web-rest200-q2"];
X.s = ["fcs-nse-pres-recent-q0", null, null, null, null, null];
// second pass, 15 Dec: 321 PDFs checked row by row (scripts/pdf-corrections-1215.mjs)
const PDF = {}; for (const [k, list] of Object.entries({ r: "ARSSBL SGMART SHOPERSTOP ZOTA DDEVPLSTIK GREENLAM SANATHAN",
  a: "BELRISE BIKAJI CEATLTD DALBHARAT EIHOTEL EXIDEIND GLAXO IKS JBMA JYOTICNC ZENTEC LEMONTREE CONCORDBIO", f: "HDFCAMC", w: "EMIL MENONBE SPORTKING SUBEXLTD",
  m: "JLHL STYRENIX VARROC ZAGGLE CAMPUS SMARTWORKS", n: "JIOFIN", d: "KISSHT", p: "TIPSMUSIC SAKAR", s: "CRAMC UTLSOLAR" })) for (const s of list.split(" ")) PDF[s] = k;
const SET = { RAYMONDREL: "r", GALLANTT: "a", BEL: "a", POWERINDIA: "a", BSE: "f", APOLLO: "w", ETHOSLTD: "m", HCC: "m", KNRCON: "m", CELLO: "m", ORIENTCEM: "m", LUMAXTECH: "m", QPOWER: "m" };
fs.rmSync(O, { recursive: true, force: true });
const slots = ["x0", "x1", "x2", "w0", "w1", "w2"], all = [...Object.keys(SET), ...Object.keys(PDF), "NEPHROPLUS", "AEQUS"];
for (const d of slots) { fs.mkdirSync(`${O}/${d}/raw`, { recursive: true }); fs.writeFileSync(`${O}/${d}/state.json`, JSON.stringify({ results: Object.fromEntries(all.map((s) => [s, {}])) })); }
const keep = (p, test) => { p.candidates = (p.candidates || []).filter(test); const ids = new Set(p.candidates.map((c) => c.candidate_id)); p.validations = (p.validations || []).filter((v) => ids.has(v.candidate_id)); };
const filesOf = (dir, s) => fs.existsSync(`output/${dir}/raw`) ? fs.readdirSync(`output/${dir}/raw`).filter((f) => f.startsWith(`${s}-20`)) : [];
for (const [s, k] of Object.entries(SET)) slots.forEach((slot, i) => {
  const dirs = [X[k][i], ...(i > 2 ? [`fcs-nse-pres-livefix-q${i - 3}`] : [])];
  for (const dir of dirs) for (const f of filesOf(dir, s)) {
    const j = R(`output/${dir}/raw/${f}`), p = j.payload;
    if (p && i > 2) {
      const list = own(s); if (!list) throw new Error(`no NSE listing for ${s}`);
      const bad = new Set((p.documents || []).filter((d) => /nsearchives/.test(d.source_url || "") && !list.has(key(d.source_url))).map((d) => d.document_id));
      const before = p.candidates?.length || 0;
      keep(p, (c) => !bad.has(c.previous_document_id) && !bad.has(c.current_document_id));
      if (before !== p.candidates.length) j.manual_correction = `15 Dec 2026: ${before - p.candidates.length} row(s) removed (another company's filing, or disputed); original output/${dir}/raw/${f}`;
      if (before !== p.candidates.length) console.log(s, slot, j.manual_correction);
    }
    // 25-PDF sample, 15 Dec: GALLANTT rows are the India Steel Outlook page (p35); RAYMONDREL is one project of 15, and its bookings, not revenue (p31)
    const drop = { GALLANTT: /Crude Steel Production|Finished Steel Consumption/i, RAYMONDREL: /TenX Era/i }[s];
    if (drop && p && i > 2) { const n = p.candidates.length; keep(p, (c) => !drop.test(c.current_source_locator?.quoted_label || ""));
      if (n !== p.candidates.length) { j.manual_correction = `15 Dec 2026: ${n - p.candidates.length} row(s) removed after PDF check; original output/${dir}/raw/${f}`; console.log(s, slot, j.manual_correction); } }
    if (s === "BSE" && slot === "w0") { // checked on the page images 15 Dec: every chart value had been misread
      const set = (c, a0, b0, label) => { c.previous_canonical_value = c.previous_raw_value = a0; c.current_canonical_value = c.current_raw_value = b0;
        for (const k2 of ["previous_source_locator", "current_source_locator"]) c[k2] = { ...c[k2], quoted_label: label }; };
      if (dir !== "fcs-nse-pres-livefix-q0") keep(p, () => false); // same PDF, earlier read: superseded
      for (const c of p.candidates) {
        if (c.canonical_metric_id === "sales_volume") set(c, 100, 120, "Average Daily Lots (Mn), equity derivatives");
        if (c.canonical_metric_id === "segment_revenue") set(c, 462, 523, "Co-location Services revenue (Throttle + Colocation & Other connectivity)");
      }
      j.manual_correction = `15 Dec 2026: values corrected to the printed chart labels (PDF pages 14 and 19); original output/${dir}/raw/${f}`;
    }
    fs.writeFileSync(`${O}/${slot}/raw/${f}`, JSON.stringify(j, null, 1));
  }
});
for (const [s, dir] of [["NEPHROPLUS", "fcs-web-rest200-q0"], ["AEQUS", "fcs-nse-pres-recent-q0"]]) for (const f of filesOf(dir, s)) {
  const j = R(`output/${dir}/raw/${f}`), p = j.payload; if (!p?.candidates?.length) continue;
  const v = (m) => p.candidates.find((c) => c.canonical_metric_id === m), pat = v("pat"), rev = v("revenue"), pm = v("pat_margin");
  for (const t of ["previous", "current"]) { const x = Number((pat[`${t}_canonical_value`] / rev[`${t}_canonical_value`] * 100).toFixed(2)); pm[`${t}_canonical_value`] = x; pm[`${t}_raw_value`] = x;
    pm[`${t}_source_locator`] = { ...pm[`${t}_source_locator`], quoted_label: "Computed: Profit after tax ÷ Revenue from operations" }; }
  if (s === "AEQUS") keep(p, (c) => c.canonical_metric_id !== "ebitda_margin"); // a copy of the PAT margin
  else { // statutory consolidated results, PDF page 13 (Rs million), same formula as the XBRL route
    const e = v("ebitda_margin"), m = (r, x, fin, dep) => Number(((r - (x - fin - dep)) / r * 100).toFixed(2));
    const set = (c, a, b, label) => { c.previous_canonical_value = c.previous_raw_value = a; c.current_canonical_value = c.current_raw_value = b;
      for (const k of ["previous_source_locator", "current_source_locator"]) c[k] = { ...c[k], quoted_label: label }; };
    set(e, m(2457.18, 2502.31, 449.98, 234.42), m(3033.98, 2670.68, 31.07, 276.81), "Computed from the statutory results: revenue less expenses before finance costs and depreciation");
    set(pm, Number((-94.74 / 2457.18 * 100).toFixed(2)), Number((335.31 / 3033.98 * 100).toFixed(2)), "Computed: Profit for the period ÷ Revenue from operations");
    const doc = p.documents.find((d) => /finaloutcomesigned/.test(d.source_url)).document_id;
    for (const c of [e, pm]) c.previous_document_id = c.current_document_id = doc;
    console.log("ebitda", e.previous_canonical_value, e.current_canonical_value);
  }
  j.manual_correction = `15 Dec 2026: PAT margin recomputed from the printed statutory profit and revenue${s === "AEQUS" ? "; duplicated EBITDA margin removed" : ""}; original output/${dir}/raw/${f}`;
  console.log(s, pm.previous_canonical_value, pm.current_canonical_value);
  fs.writeFileSync(`${O}/x0/raw/${f}`, JSON.stringify(j, null, 1));
}

const used = new Set();
for (const [s, k] of Object.entries(PDF)) slots.forEach((slot, i) => {
  if (!X[k][i]) return;
  for (const f of filesOf(X[k][i], s)) {
    const j = R(`output/${X[k][i]}/raw/${f}`), done = correct(LIVE, s, j.payload);
    if (done.length) { done.forEach((e) => used.add(e)); j.manual_correction = `15 Dec 2026: ${done.length} Execution row(s) corrected or removed after PDF check; original output/${X[k][i]}/raw/${f}`; }
    fs.writeFileSync(`${O}/${slot}/raw/${f}`, JSON.stringify(j, null, 1));
  }
});
console.log(`PDF check: ${used.size} of ${LIVE.length} corrections applied`, LIVE.filter((e) => !used.has(e)).map((e) => `${e[0]} ${e[1]}`).join("; "));
const missing = all.filter((s) => !fs.readdirSync(`${O}/x0/raw`).some((f) => f.startsWith(`${s}-20`))); if (missing.length) throw new Error(`no latest file: ${missing}`);
