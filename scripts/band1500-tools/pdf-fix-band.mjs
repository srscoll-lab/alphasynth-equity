// Applies the BAND list of pdf-corrections-1215.mjs; originals go to output/quarantine-1215/pdf321.
import fs from "node:fs"; import { BAND, correct } from "../pdf-corrections-1215.mjs";
const used = new Set(), syms = new Set(BAND.map((e) => e[0]));
for (const d of ["fcs-web-band1500-q0", "fcs-web-band1500-q0-B"]) for (const f of fs.readdirSync(`output/${d}/raw`)) { const s = f.replace(/-20\d\d-.*$/, ""); if (!syms.has(s)) continue;
  const path = `output/${d}/raw/${f}`, text = fs.readFileSync(path, "utf8"), j = JSON.parse(text), done = correct(BAND, s, j.payload); if (!done.length) continue;
  const q = `output/quarantine-1215/pdf321/${d}`; fs.mkdirSync(q, { recursive: true }); if (!fs.existsSync(`${q}/${f}`)) fs.writeFileSync(`${q}/${f}`, text);
  done.forEach((e) => used.add(e)); j.manual_correction = `15 Dec 2026: ${done.length} Execution row(s) corrected or removed after PDF check; original ${q}/${f}`; fs.writeFileSync(path, JSON.stringify(j, null, 1)); }
console.log(`${used.size} of ${BAND.length} applied; not found:`, BAND.filter((e) => !used.has(e)).map((e) => `${e[0]} ${e[1]}`).join("; "));
