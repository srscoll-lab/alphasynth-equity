// 16 Dec 2026: page-checked Execution rows from the wide page-reading run (owner "Yes, run the 376", "Yes, download 104").
// Reader rows only: each is kept, corrected or removed per scripts/band1500-tools/wide376.verdicts.txt; none is added by hand.
// Originals stay in their run folders. Live companies -> output/fcs-wide376-1216/{x0,w0}; band companies -> .../{bx0,bw0}.
import fs from "node:fs";
import { respell } from "./fcs-unit-respell.ts";
import { mergedPayload, normalisePayload, provisionalScore } from "./fcs-lifecycle-score.ts";
// @ts-ignore plain ESM in the sibling repository
import { scoreFundamentalChangeReview as scorer } from "../../alphasynth-bms-v2/src/fcs-review-scorer.mjs";
const R = (f: string) => JSON.parse(fs.readFileSync(f, "utf8")), O = "output/fcs-wide376-1216";
const figs = R("output/spotcheck-1215/wide376.figures.json"), V = fs.readFileSync("scripts/band1500-tools/wide376.verdicts.txt", "utf8").split(/\r?\n/)
  .filter((l) => l && l[0] !== "#").map((l) => { const [s, m, q, act, val, why] = l.split("|"); return { s, m, q, act, val, why, used: 0 }; });
const verdict = (r: any) => V.find((v) => v.s === r.s && v.m === r.m && String(r.q).trim().startsWith(v.q));
const rows: any[] = [...figs.keep, ...figs.drop.filter((r: any) => verdict(r)?.act === "restore")];
// GANESHCP: distributors 1,076 > 1,089 (March to September 2026), confirmed on page 36 on 15 Dec; read in the earlier test run.
for (const d of ["output/fcs-web-wide-test3-A", "output/fcs-web-wide-test3-B"]) for (const f of fs.readdirSync(`${d}/raw`).filter((x) => x.startsWith("GANESHCP-20")))
  for (const c of R(`${d}/raw/${f}`).payload.candidates) if (+c.previous_canonical_value === 1076 && +c.current_canonical_value === 1089)
    rows.push({ s: "GANESHCP", list: R("output/spotcheck-1215/provisional.json").find((x: any) => x.s === "GANESHCP").l, dir: d, m: c.canonical_metric_id, q: c.current_source_locator?.quoted_label || "", a: 1076, b: 1089, u: c.canonical_unit });
const src = fs.readFileSync("scripts/build-fcs-research-batch.ts", "utf8");
const sets = [...src.matchAll(/summary: "([^"]+)"(?:, scores: "([^"]+)")?, q0: "([^"]+)", fill0: "([^"]+)"/g)].map((m) => ({ q0: m[3], fill: m[4] })).filter((s) => !s.q0.includes("fcs-wide376"));
sets.sort((a, b) => Number(b.q0.includes("livefix")) - Number(a.q0.includes("livefix")));
const backup = "output/fcs-research-batch-20261130.before-wide376.json";
if (!fs.existsSync(backup)) fs.copyFileSync("public/data/fcs-research-batch-20261130.json", backup);
const batch = new Map<string, any>(R(backup).companies.map((c: any) => [c.symbol, c]));
const filesOf = (dir: string, s: string) => fs.existsSync(`${dir}/raw`) ? fs.readdirSync(`${dir}/raw`).filter((f) => f.startsWith(`${s}-20`)) : [];
const scoreOf = (x: string, w: string, s: string) => { const m = mergedPayload(x, w, s); if (!m) return null; const { payload } = normalisePayload(m.payload); let r: any;
  try { r = (scorer as any)({ symbol: s, ...payload }); } catch (e) { r = { score_publishable: false, reasons: [String(e)] }; }
  let p: number | null = null; try { p = provisionalScore(s, payload, r); } catch { /* none */ }
  return { fcs: r.score_publishable ? r.fcs_score : null, p, reasons: r.reasons, rejected: r.rejected_candidates }; };
fs.rmSync(O, { recursive: true, force: true });
// Earlier quarters (unchanged evidence) of the set each company came from, so the app's own lifecycle rules can run.
const EARLIER: Record<string, [string, string, string, string]> = {}; // q0 dir -> x1, x2, w1, w2
for (const [k, x, w] of [["output/fcs-livefix-1215/x0", "fcs-livefix-1215/x", "fcs-livefix-1215/w"], ["output/tmp-477-q0", "fcs-xbrl-477/q", "fcs-nse-pres-477q"], ["output/tmp-fin-q0", "fcs-xbrl-fin/q", "fcs-web-fin-q"],
  ["output/fcs-xbrl-watchlist/q0", "fcs-xbrl-watchlist/q", "fcs-nse-pres-q"], ["output/fcs-xbrl-micro/q0", "fcs-xbrl-micro/q", "fcs-nse-pres-micro-q"], ["output/fcs-xbrl-rest200/q0", "fcs-xbrl-rest200/q", "fcs-web-rest200-q"],
  ["output/fcs-xbrl-pilot1000/q0", "fcs-xbrl-pilot1000/q", "fcs-web-pilot1000-q"], ["output/fcs-xbrl-band1500/q0", "fcs-xbrl-band1500/q", "fcs-web-band1500-q"]] as string[][])
  EARLIER[k] = [`output/${x}1`, `output/${x}2`, `output/${w}1`, `output/${w}2`];
for (const d of ["x0", "w0", "bx0", "bw0", "x1", "x2", "w1", "w2", "bx1", "bx2", "bw1", "bw2"]) fs.mkdirSync(`${O}/${d}/raw`, { recursive: true });
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-6), record: any[] = [], out: any[] = [], state: Record<string, any> = { x0: {}, bx0: {} };
for (const s of [...new Set(rows.map((r) => r.s))].sort()) {
  const mine = rows.filter((r) => r.s === s), live = mine[0].list === "live"; let wide: any = null, name = "";
  for (const dir of new Set(mine.map((r) => r.dir))) for (const f of filesOf(dir as string, s)) {
    const j = R(`${dir}/raw/${f}`), kept: any[] = [];
    for (const c of j.payload?.candidates || []) {
      const q = c.current_source_locator?.quoted_label || "", r = mine.find((x) => x.dir === dir && !x.done && x.m === c.canonical_metric_id && x.q === q && near(+c.previous_canonical_value, x.a) && near(+c.current_canonical_value, x.b));
      if (!r) continue; r.done = true; const v = verdict(r); if (v) v.used++;
      const set = (side: string, n: string) => { c[`${side}_canonical_value`] = c[`${side}_raw_value`] = Number(n); };
      if (v?.act === "fixa") set("previous", v.val); if (v?.act === "fixboth") { const [a, b] = v.val.split(">"); set("previous", a); set("current", b); }
      if (v?.act.startsWith("fix")) c.manual_correction = `16 Dec 2026, PDF page image: ${v.why}`;
      record.push({ ...r, done: undefined, result: !v || v.act === "restore" ? "matches" : v.act === "drop" ? "removed" : "corrected", na: +c.previous_canonical_value, nb: +c.current_canonical_value, why: v?.why || "" });
      if (v?.act !== "drop") { respell(c);
        if (s === "AJMERA" && c.canonical_metric_id === "segment_revenue") { c.canonical_metric_id = "order_inflow"; c.source_metric_label = "order_inflow"; c.manual_correction = "16 Dec 2026, PDF page 2: property sales booked, not revenue"; }
        kept.push(c); }
    }
    if (!kept.length) continue;
    const ids = new Set(kept.map((c) => c.candidate_id)), dd = new Set(kept.flatMap((c) => [c.previous_document_id, c.current_document_id])), p = j.payload;
    p.candidates = kept; p.validations = (p.validations || []).filter((v: any) => ids.has(v.candidate_id)); p.documents = (p.documents || []).filter((d: any) => dd.has(d.document_id));
    j.manual_correction = `16 Dec 2026: only rows confirmed or corrected on the PDF page; original ${dir}/raw/${f}`; wide = j; name = f;
  }
  if (!wide) { out.push({ s, live, note: "no confirmed figure" }); continue; }
  const cands = live ? sets : [{ q0: "output/fcs-xbrl-band1500/q0", fill: "output/fcs-web-band1500-q0" }, { q0: "output/fcs-web-band1500-q0", fill: "output/fcs-web-band1500-q0" }];
  const want = live ? batch.get(s)?.fcsScore : null; let home: any = null, before: any = null;
  for (const c of cands) { if (!filesOf(c.q0, s).length) continue; const r = scoreOf(c.q0, c.fill, s); if (!r || r.p === null && r.fcs === null) continue; if (live && (r.fcs ?? r.p) !== want) continue; home = c; before = r; break; }
  if (!home) { out.push({ s, live, note: `current score ${want} not reproduced` }); continue; }
  const X = live ? "x0" : "bx0", W = live ? "w0" : "bw0";
  // Newest base file only (it is the one used); older fills keep supplying the factors they supplied before.
  for (const f of filesOf(home.q0, s)) fs.copyFileSync(`${home.q0}/raw/${f}`, `${O}/${X}/raw/${f}`);
  // Document-only companies: the base is itself a website run; its Execution rows (never counted: refused by the scorer) give way to the checked ones.
  if (home.q0 === home.fill) for (const d of [`${O}/${X}/raw`]) for (const f of fs.readdirSync(d).filter((f) => f.startsWith(`${s}-20`))) { const j = R(`${d}/${f}`);
    if (!j.payload) continue; j.payload.candidates = (j.payload.candidates || []).filter((c: any) => c.factor_id !== "execution"); const ids = new Set(j.payload.candidates.map((c: any) => c.candidate_id));
    j.payload.validations = (j.payload.validations || []).filter((v: any) => ids.has(v.candidate_id)); fs.writeFileSync(`${d}/${f}`, JSON.stringify(j, null, 1)); }
  for (const f of filesOf(home.fill, s)) fs.copyFileSync(`${home.fill}/raw/${f}`, `${O}/${W}/raw/${f}`);
  const same = scoreOf(`${O}/${X}`, `${O}/${W}`, s);
  fs.writeFileSync(`${O}/${W}/raw/${name.replace(/-20\d\d-[^.]*/, "-2026-12-16T120000000Z-wide")}`, JSON.stringify(wide, null, 1));
  const after = scoreOf(`${O}/${X}`, `${O}/${W}`, s);
  if (after?.fcs !== null) state[X][s] = {}; // a company that stays provisional keeps its old set (Go Digit: earlier checkpoints)
  const P = live ? "" : "b", prior = EARLIER[home.q0]; if (!prior) console.log(s, "no earlier-quarter folders for", home.q0);
  (prior || []).forEach((d, i) => { for (const f of filesOf(d, s)) fs.copyFileSync(`${d}/raw/${f}`, `${O}/${P}${["x1", "x2", "w1", "w2"][i]}/raw/${f}`); });
  out.push({ s, live, before: before.fcs ?? before.p, beforeType: before.fcs === null ? "p" : "4", check: (same?.fcs ?? same?.p) === (before.fcs ?? before.p), after: after?.fcs ?? after?.p, type: after?.fcs === null ? "p" : "4",
    note: after?.fcs === null ? JSON.stringify([after?.reasons, after?.rejected]).slice(0, 220) : "" });
}
for (const p of ["", "b"]) for (const d of ["x0", "x1", "x2", "w0", "w1", "w2"]) fs.writeFileSync(`${O}/${p}${d}/state.json`, JSON.stringify({ results: state[`${p}x0`] }));
fs.writeFileSync(`${O}/result.json`, JSON.stringify({ out, record }, null, 1));
for (const r of out) console.log(r.s.padEnd(11), r.live ? "live" : "band", r.before !== undefined ? `${r.before}${r.beforeType} -> ${r.after}${r.type}${r.check ? "" : "  BASE MISMATCH"}` : "", r.note);
const n = (f: any) => record.filter(f).length;
console.log("figures", record.length, "matches", n((r: any) => r.result === "matches"), "corrected", n((r: any) => r.result === "corrected"), "removed", n((r: any) => r.result === "removed"), "| unused verdicts", V.filter((v) => !v.used).map((v) => `${v.s} ${v.q}`).join("; "),
  "| rows not found", rows.filter((r) => !r.done).map((r) => `${r.s} ${r.q}`).join("; "));
for (const l of [true, false]) console.log(l ? "live" : "band", "four-factor now", out.filter((r) => r.live === l && r.type === "4").length, "still provisional", out.filter((r) => r.live === l && r.type !== "4").map((r) => r.s).join(" "));
