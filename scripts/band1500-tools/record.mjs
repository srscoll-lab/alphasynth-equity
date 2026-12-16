// Writes the reusable record of the 15 Dec 2026 PDF check: one line per stored figure.
import fs from "node:fs"; import { LIVE, BAND } from "../pdf-corrections-1215.mjs";
const R = (f) => JSON.parse(fs.readFileSync(f)), B = "output/spotcheck-1215/"; const docs = new Map(R(B + "remaining-exec-docs.json").map((d) => [d.file, d]));
const near = (a, b) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-5); const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const out = ["list,company,pdf,url,page,measure,label,unit,earlier_stored,latest_stored,result,earlier_verified,latest_verified,verified_label,note"], n = {}; const bad = { live: new Set(), band: new Set() }, all = { live: new Set(), band: new Set() };
for (const o of R(B + "rest.locate.json")) o.rows.forEach((r, i) => { const e = (o.g === "live" ? LIVE : BAND).find(([s, v, , , , f]) => s === o.s && near(r.p, v[0]) && near(r.c, v[1]) && (!f || r.m === f || r.l.startsWith(f)));
  const page = e?.[3] ?? o.pages.find((p) => p.rows.includes(i))?.n ?? ""; const found = !o.missing.includes(i);
  const res = e ? (e[2] === "drop" ? "removed" : "corrected") : found ? "matches" : "latest checked; earlier computed from growth or from an earlier filing"; n[res] = (n[res] || 0) + 1; all[o.g].add(o.s); if (e) bad[o.g].add(o.s);
  const x = e && e[2] !== "drop" ? e[2] : {}; out.push([o.g, o.s, o.file, docs.get(o.file)?.u, page, r.m, r.l, r.u, r.p, r.c, res, res === "removed" ? "" : x.p ?? r.p, res === "removed" ? "" : x.c ?? r.c, res === "removed" ? "" : x.l ?? r.l, e?.[4] ?? ""].map(q).join(",")); });
fs.writeFileSync("C:/Users/admin/Documents/Trading-Strategy/reports/PDF_check_record_Q2FY27.csv", "\ufeff" + out.join("\r\n"));
console.log(n, "rows", out.length - 1); for (const g of ["live", "band"]) console.log(g, all[g].size, "companies,", bad[g].size, "with an error:", [...bad[g]].join(" "));
