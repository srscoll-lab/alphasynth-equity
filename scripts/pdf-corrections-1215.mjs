// 15 Dec 2026: results of checking 321 Q2 FY27 PDFs against the stored Execution rows (page images).
// Each entry: [symbol, [previous, current] as stored, what to do, page, note, label filter?]. "drop" removes the row;
// an object corrects an existing row (p = earlier, c = latest, l = printed label). No row is ever added.
const D = "drop";
export const LIVE = [
  ["ARSSBL", [92326, 122951], { c: 98179 }, 11, "122,951 is the half-year figure"],
  ["BELRISE", [90.6, 127.4], { l: "4W Passenger Segmental Revenue Breakup - Q2 FY27" }, 9, "labels were swapped"],
  ["BELRISE", [153.7, 225.4], { l: "Commercial Segmental Revenue Breakup - Q2 FY27" }, 9, "labels were swapped"],
  ["BIKAJI", [43877, 46075], { l: "Total sales volume (tonnes)" }, 18, "company total, not Ethnic Snacks"],
  ["BIKAJI", [830.3, 938.5], { p: 480.5, c: 575.1 }, 18, "company total was stored as Ethnic Snacks"],
  ["BIKAJI", [263.9, 319.7], { l: "Impulse Packs Revenue from Operations" }, 26, "labels were swapped"],
  ["BIKAJI", [519.1, 552.3], { l: "Family Packs Revenue from Operations" }, 26, "labels were swapped"],
  ["CEATLTD", [3773, 4762], D, null, "whole-company revenue"], ["CEATLTD", [3701, 4548], D, null, "whole-company revenue"],
  ["CRAMC", [118700, 124400], { p: 119700 }, null, "118,700 is June 2026"], ["CRAMC", [27, 29], D, null, "earlier figure not printed"], ["CRAMC", [2, 2], D, null, "a spoken remark, not a reported figure"],
  ["DALBHARAT", [62, 63], { p: 22, c: 25, l: "Premium Share (%)" }, 21, "62>63 is trade share"],
  ["EIHOTEL", [71, 72], { p: 72, c: 71 }, 8, "periods were reversed"],
  ["EMIL", [1638, 2095], { p: 1408, c: 1638 }, 7, "2,095 is Q1 FY27"], ["EMIL", [242, 301], { l: "Andhra Pradesh Revenue" }, 8, "labels were rotated"],
  ["EMIL", [114, 166], { l: "Delhi NCR Revenue" }, 8, "labels were rotated"], ["EMIL", [226, 264], { l: "Telangana – UP Country Revenue" }, 8, "labels were rotated"],
  ["EXIDEIND", [4178, 5026], D, null, "whole-company revenue"], ["GLAXO", [27.6, 27.8], D, null, "no September-quarter figure printed"],
  ["HDFCAMC", [11.1, 11.4], { p: 11.4, c: 11.1 }, 10, "periods were reversed"],
  ["IKS", [781.1, 1592.5], D, null, "whole-company revenue"], ["IKS", [354.8, 341.8], D, null, "customer concentration, not a segment"],
  ["JBMA", [831.69, 1086.97], { c: 1036.97 }, 3, "misread digit; the three lines add to the printed total"],
  ["JIOFIN", [14515, 22746], { p: 12890, c: 22769 }, 19, "closing AUM was stored as the quarterly average"],
  ["JLHL", [57.4, 56.4], { p: 309.8, c: 358.5, l: "IPD income" }, 5, "57.4>56.4 is net profit"],
  ["JYOTICNC", [809, 809], D, null, "earlier figure not printed"], ["JYOTICNC", [1900, 1900], D, null, "earlier figure not printed"],
  ["MENONBE", [43.58, 67.06], { c: 70.82 }, 9, "67.06 is Q1 FY27"],
  ["KISSHT", [4087, 9317], { p: 5533 }, null, "4,087 is March 2025; Sep-25 AUM is printed in the AUM chart", "assets_under_management"], ["KISSHT", [4087, 9317], D, null, "duplicate of the AUM row", "loan_assets"],
  ["SGMART", [45.5, 202.4], D, 20, "45.5 is Q4 FY26; no Q2 FY26 figure printed"],
  ["SHOPERSTOP", [13, 14], D, null, "earlier figure not printed"], ["SHOPERSTOP", [117, 119], D, 19, "earlier figure not printed"],
  ["SPORTKING", [96, 96], D, null, "one standing statement, no comparison"],
  ["STYRENIX", [50.8, 51.2], { p: 45.2, c: 43.4 }, 7, "50.8>51.2 is net profit"], ["SUBEXLTD", [68.91, 85.59], D, null, "whole-company revenue"],
  ["TIPSMUSIC", [73, 73], D, null, "no Q2 FY26 figure printed"],
  ["TIPSMUSIC", [37, 73], D, null, "37 is a percentage, not last year's releases (older read)"],
  ["VARROC", [781.9, 985.4], { l: "Powering India’s Mobility: Body System Solutions" }, null, "wrong label"],
  ["ZAGGLE", [1739, 1954], { p: 3674, c: 4236 }, 8, "1,739>1,954 is program fees"], ["ZAGGLE", [1.53, 1.6], { p: 11.8, c: 15.9 }, 8, "misread"],
  ["ZAGGLE", [17.4, 19.5], { p: 173.9, c: 195.4 }, 8, "ten times too small"], ["ZAGGLE", [32.4, 36.9], { p: 246.5, c: 368.6 }, 8, "wrong earlier figure and ten times too small"],
  ["ZENTEC", [173.57, 345.13], D, null, "whole-company revenue"], ["ZOTA", [24.5913, 17.905], { p: 17.905, c: 24.5913 }, 2, "periods were reversed"],
  ["SAKAR", [20, 35], D, null, "not printed in the press release"], ["CAMPUS", [305, 315], D, 3, "earlier figure not from a September 2025 document"],
  ["LEMONTREE", [133, 138], D, 7, "earlier figure not printed"], ["LEMONTREE", [3, 8], D, 39, "earlier figure not printed"],
  ["UTLSOLAR", [2180, 4180], D, 8, "installed capacity, not output; September 2025 figure not printed"],
  ["CONCORDBIO", [126, 178.7], { p: 191.8, c: 250.2 }, 7, "domestic revenue was stored as API", "API"], ["CONCORDBIO", [121.1, 130.4], { p: 55.3, c: 58.9 }, 7, "export revenue was stored as Formulation", "Formulation"],
  ["DDEVPLSTIK", [75, 81], D, 24, "full-year figures in reverse order (FY26, FY25)"], ["GREENLAM", [574.664, 658.01], { p: 657.96 }, 5, "misread; 657.96 is printed"],
  ["SMARTWORKS", [35, 41], D, 3, "share of rent from large clients, a concentration measure"], ["SANATHAN", [90, 94], D, 12, "spoken remark about two plants, no year-ago figure"],
];
export const BAND = [
  ["MENONBE", [43.58, 67.06], { c: 70.82 }, 9, "67.06 is Q1 FY27"], ["SPORTKING", [96, 96], D, null, "one standing statement, no comparison"], ["SAKAR", [20, 35], D, null, "not printed in the press release"],
  ["CAPACITE", [646, 771], D, null, "whole-company revenue"], ["DPABHUSHAN", [203495, 101909], D, 10, "full year against half year"],
  ["DPABHUSHAN", [11, 13], { p: 11, c: 14, l: "Showrooms, counted from the printed opening dates" }, 28, "computed: 11 open at September 2025, 14 at 30 October 2026"],
  ["EPACKPEB", [655.6, 1124.3], D, null, "half-year flow"], ["EPACKPEB", [651.6, 774.5], D, null, "half-year flow"], ["EPACKPEB", [77.6, 92.5], D, null, "half-year flow"],
  ["EXPLEOSOL", [95, 93], { p: 200, c: 217 }, 10, "95>93 is debtor days"],
  ["PUNJABCHEM", [139, 141], { l: "International" }, 7, "labels were swapped"], ["PUNJABCHEM", [116, 186], { l: "Domestic" }, 7, "labels were swapped"],
  ["ROHLTD", [59.4, 55.5], { p: 27.2, c: 30.7, l: "Owned" }, 21, "chart values were mixed up"], ["ROHLTD", [36, 30.7], { p: 36, c: 59.4, l: "Lease / Revenue Share" }, 21, "chart values were mixed up"],
  ["ROHLTD", [19.2, 16], { p: 16, c: 19.6, l: "Joint Venture / Associate" }, 21, "chart values were mixed up"], ["ROHLTD", [7.5, 9.6], D, 21, "part of the joint-venture line"], ["ROHLTD", [27.2, 38.9], { p: 7.5, c: 8.3, l: "Managed hotels" }, 21, "chart values were mixed up"],
  ["SDBL", [-21, -21], D, null, "one growth figure used twice"],
  ["TALBROAUTO", [24.1, 33.3], { p: 142.8, c: 176.4 }, 2, "EBITDA was stored as revenue"], ["TALBROAUTO", [12.9, 15.3], { p: 75.5, c: 92.5 }, 2, "EBITDA was stored as revenue"], ["TALBROAUTO", [7.4, 9.7], { p: 39.6, c: 60.8 }, 2, "EBITDA was stored as revenue"],
  ["TINNARUBR", [81, 112], D, 11, "half-year flow"], ["TINNARUBR", [62, 85], D, 11, "half-year flow"], ["TINNARUBR", [53, 57], D, 11, "half-year flow"], ["TINNARUBR", [19, 21], D, 11, "half-year flow"], ["TINNARUBR", [66000, 86000], D, 12, "half-year flow"],
  ["TNPETRO", [468.26, 941.63], D, null, "whole-company revenue"], ["UNIECOM", [0, 14.5], D, 10, "the zero is not printed"], ["VENUSPIPES", [8.9, 8.9], D, null, "earlier figure printed as NA"],
  ["WEALTH", [26157, 26750], { p: 21746, c: 22146 }, 16, "proforma count including a company being acquired"],
  ["WINDLAS", [197.01, 264], { p: 160, c: 215 }, 3, "264 is total revenue"], ["WINDLAS", [9.52, 12], { p: 10 }, 3, "10 is printed"],
  ["CENTENKA", [17054, 17920], { p: 17920, c: 20162, l: "Total sales volume (MT)" }, 6, "wrong quarter and label"], ["CEINSYS", [574, 805], D, 5, "earlier figure only implied"],
  ["HINDOILEXP", [24986.28, 27484.67], D, null, "whole-company revenue"], ["SRM", [191, 304], D, 6, "whole-company revenue"], ["SRM", [2500, 2556.1], D, 7, "earlier figure not printed"],
  ["INDOTECH", [1406, 1453], D, 10, "earlier figure not printed"], ["STANLEY", [66, 70], D, 4, "66 is receivable days"], ["VIVIANA", [90.6285, 117.2081], D, 7, "no year-ago segment figure printed"], ["VIVIANA", [0, 1.78], D, 7, "not segment revenue"],
  ["TIL", [78.27, 100.66], D, 4, "whole-company revenue (one segment)"], ["ARKADE", [215, 151], { p: 189 }, 5, "printed growth is (20.1)%: 1,510 / 0.799 = 1,890 mn"],
  ["RML", [53, 83], { c: 87, l: "Light Metal Castings Business Sales (Rs. Crs.)" }, 16, "labels were rotated; 87 printed (43 + 44)"], ["RML", [132, 145], { l: "Engine Components Business Sales (Rs. Crs.)" }, 16, "labels were rotated"],
  ["RML", [444, 649], { l: "Steering & Linkage Business Sales (Rs. Crs.)" }, 16, "labels were rotated"], ["RML", [140, 187], { l: "Brake Components Business Sales (Rs. Crs.)" }, 16, "labels were rotated"],
];
const near = (a, b) => Math.abs(Number(a) - b) <= Math.max(1e-6, Math.abs(b) * 1e-5);
export function correct(list, symbol, payload) {
  const done = []; if (!payload?.candidates) return done;
  // decide on the stored values first, so one correction can never trigger another
  // values above are in the batch's normalised unit; the raw file may hold million or lakh, so the same factor k is applied to the new figures
  const scale = (c, [a, b]) => [1, 10, 100, 0.01].find((k) => near(c.previous_canonical_value, a * k) && near(c.current_canonical_value, b * k));
  const plan = payload.candidates.map((c) => c.factor_id !== "execution" ? null : list.find(([s, v, , , , f]) => s === symbol && scale(c, v)
    && (!f || c.canonical_metric_id === f || String(c.current_source_locator?.quoted_label || "").startsWith(f))));
  payload.candidates.forEach((c, i) => { const e = plan[i]; if (!e) return; done.push(e); const x = e[2], k0 = scale(c, e[1]), n = (v) => Number((v * k0).toPrecision(12)); if (x === D) return;
    if (x.p !== undefined) c.previous_canonical_value = c.previous_raw_value = n(x.p); if (x.c !== undefined) c.current_canonical_value = c.current_raw_value = n(x.c);
    for (const k of ["previous_source_locator", "current_source_locator"]) c[k] = { ...c[k], ...(x.l ? { quoted_label: x.l } : {}), ...(e[3] ? { page: e[3] } : {}) };
    if (x.l && c.source_metric_label !== c.canonical_metric_id) c.source_metric_label = x.l; c.manual_correction = `15 Dec 2026, PDF${e[3] ? ` page ${e[3]}` : ""}: ${e[4]}`; });
  payload.candidates = payload.candidates.filter((_, i) => plan[i]?.[2] !== D);
  const ids = new Set(payload.candidates.map((c) => c.candidate_id)); payload.validations = (payload.validations || []).filter((v) => ids.has(v.candidate_id));
  return done;
}
