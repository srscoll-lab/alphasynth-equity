// Hidden 10-company trial. Reads PDFs already on this PC; downloads nothing.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import { checkFact, dropRepeats, documentNamesCompany, type DraftFact } from "../src/deep-dive-facts.ts";
const OUT = process.argv[2], symbols = process.argv.slice(3);
const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const batch = read("public/data/fcs-research-batch-20261130.json").companies, landing = read("public/data/business-change-landing.json").companies;
const ai = new GoogleGenAI({ vertexai: true, project: "my-nse-research-app", location: "us-central1" });
const ask = async (prompt: string, schema: any) => {
  for (let attempt = 1; ; attempt++) try {
    const r = await ai.models.generateContent({ model: "gemini-2.5-flash", contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { temperature: 0, maxOutputTokens: 32000, responseMimeType: "application/json", responseSchema: schema } });
    return JSON.parse(r.text || "");
  } catch (error) { if (attempt === 3) throw error; await new Promise(done => setTimeout(done, 8000 * attempt)); }
};
const S = { type: "STRING" };
async function one(symbol: string) {
  const company = batch.find((c: any) => c.symbol === symbol); if (!company) throw new Error(`${symbol} not in the score library`);
  const source = company.factors.find((f: any) => f.source === "Company presentation (NSE filing)");
  const pdf = ["rest", "wide376"].map(d => `output/spotcheck-1215/${d}/${symbol}__1.pdf`).find(p => fs.existsSync(p));
  const result: any = { symbol, name: company.companyName, score: company.fcsScore, lifecycle: company.lifecycle, checkpoints: company.checkpoints, period: company.fcsPeriod,
    figures: company.factors, price: landing.find((c: any) => c.symbol === symbol)?.price ?? null, document: null, facts: [], rejected: [], note: null };
  if (!source || !pdf) result.note = "No company document held, so no business facts are shown.";
  else {
    const pages = execFileSync("pdftotext", ["-enc", "UTF-8", pdf, "-"], { encoding: "utf8", maxBuffer: 64e6 }).split("\f");
    if (!documentNamesCompany(company.companyName, pages)) result.note = "The document does not name this company in its opening pages, so it was not used.";
    else {
      result.document = { url: source.url, file: pdf };
      const draft: DraftFact[] = await ask(`Below is a document filed by ${company.companyName}. List facts about what this company is and does, for a reader who has never heard of it.
Use ONLY this document. Never use your own knowledge. If the document does not say it, leave it out.
Topics: business (what it makes or sells, to whom), brands (brands it owns or runs), group (subsidiaries, joint ventures, what each does), footprint (plants, stores, hospitals, countries), claim (what management says about its position or plans), risk (difficulties, closures, disputes or weak areas the document itself mentions).
Rules:
- statement: one short plain sentence, about ONE thing. Say who owns or runs what exactly as the document says.
- quote: copied character for character from ONE page, one continuous passage of 4 to 40 words, which alone proves the whole statement. Every name and number in the statement must be in the quote.
- Exception, only for business and footprint: when a list or chart has no sentence, join 2 to 8 exact passages from the SAME page with " | ".
- Describe only what is true now. Skip company history, past acquisitions and events that may since have changed.
- Skip legal and forward-looking disclaimers, marketing campaigns, and facts about another company unless the passage says how it is linked to ${company.companyName}.
- Shops, dealers or outlets that stock its products are not its own: say "its products reach about N outlets".
- page: the number in the [PAGE n] marker above the quote.
- No rupee amounts, percentages, revenue, profit or margin statements.
- Write "has" or "runs", and "owns" only when the quote says owned. Never list a subsidiary or a reporting region as a brand. A brand or group quote must itself show the link to the company.
- If the passage says a number includes or excludes something, the statement must say so too.
- risk is only for a difficulty the document admits, never a plan or goal.
- No praise or opinion. Do not say a brand is owned by the company if the page shows it as a customer, partner, supplier or competitor.
- At most 4 facts per topic, fewer if the document says little. Leave a topic out if there is nothing.

${pages.map((p, i) => `[PAGE ${i + 1}]\n${p}`).join("\n").slice(0, 150000)}`,
        { type: "ARRAY", items: { type: "OBJECT", properties: { topic: { type: "STRING", enum: ["business", "brands", "group", "footprint", "claim", "risk"] }, statement: S, quote: S, page: { type: "INTEGER" } }, required: ["topic", "statement", "quote", "page"] } });
      const checked = draft.map(f => checkFact(f, company.companyName, pages));
      const passed = dropRepeats(checked.filter(f => f.ok)); result.rejected = checked.filter(f => !f.ok);
      const verdicts = passed.length ? await ask(`For each item decide whether the page of a document filed by ${company.companyName} proves the statement. Be strict: the quote itself must say it, the page is only there to show the setting. Answer false if the statement adds anything, is only loosely related to its quote, describes history as if it were true today, names the wrong owner, mixes up a customer, partner or competitor with the company, turns a plan into something done, or leaves out a date or condition that changes the meaning. Judge only from the quote and its page, not your own knowledge.\n\n${passed.map((f, i) => `ITEM ${i}\nSTATEMENT: ${f.statement}\nQUOTE: ${f.quote}\nPAGE: ${pages[f.page - 1].slice(0, 5000)}`).join("\n\n")}`,
        { type: "ARRAY", items: { type: "OBJECT", properties: { item: { type: "INTEGER" }, proven: { type: "BOOLEAN" }, why: S }, required: ["item", "proven", "why"] } }) : [];
      passed.forEach((f, i) => { const v = verdicts.find((x: any) => x.item === i);
        if (v?.proven === true) result.facts.push(f); else result.rejected.push({ ...f, ok: false, reason: `second check: ${v?.why || "no answer"}` }); });
    }
  }
  fs.writeFileSync(path.join(OUT, `${symbol}.json`), JSON.stringify(result, null, 1));
  console.log(symbol, "kept", result.facts.length, "rejected", result.rejected.length, result.note || "");
}
fs.mkdirSync(OUT, { recursive: true });
for (const symbol of symbols) await one(symbol).catch(error => console.log(symbol, "FAILED", String(error).slice(0, 300)));
