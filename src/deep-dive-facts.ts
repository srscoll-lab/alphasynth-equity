// Rules for the rebuilt deep dive (trial, not used by the app).
// A business fact is kept only when its quote is really printed in the company's own
// document and the statement adds no name or number that the quote does not contain.

export type FactTopic = "business" | "brands" | "group" | "footprint" | "claim" | "risk";
export type DraftFact = { topic: FactTopic; statement: string; quote: string; page: number };
export type CheckedFact = DraftFact & { ok: boolean; reason?: string };

const plain = (text: string) => text.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .replace(/[\u2010-\u2015]/g, "-").replace(/\u00ad/g, "").replace(/&/g, " and ").replace(/\s+/g, " ").trim().toLowerCase();
// Line breaks and bullets split printed sentences, so compare letters and digits only.
const squash = (text: string) => plain(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The statement without the company's own name, so the 5 in 5paisa is not read as a figure. */
function squashName(statement: string, name: string): string {
  const digitWords = name.split(" ").filter(word => /\d/.test(word) && /\p{L}/u.test(word));
  return digitWords.reduce((text, word) => text.replace(new RegExp(word, "gi"), ""), statement);
}

/** Page (1-based) that prints the quote; the stated page wins when several do. */
export function findQuotePage(quote: string, pages: string[], stated: number): number | null {
  const wanted = squash(quote);
  if (wanted.split(" ").length < 3) return null;
  const printed = (page: number) => ` ${squash(pages[page - 1] || "")} `.includes(` ${wanted} `);
  if (stated >= 1 && stated <= pages.length && printed(stated)) return stated;
  const found = pages.findIndex((_, index) => printed(index + 1));
  return found < 0 ? null : found + 1;
}

// Results figures come from the filings only, never from this step.
const RESULT_FIGURE = /₹|\brs\.?\s*\d|\binr\b|\bcrores?\b|\bcr\b|\blakhs?\b|\d\s*%|\bper ?cent\b|\bbps\b|\bebitda\b|\bpat\b|\brevenues?\b|\bprofits?\b|\bmargins?\b/i;
const SUPERLATIVE = /\b(largest|leading|leader|best|highest|award[- ]winning|first|fastest|only|no\.? ?1|number one|most|pioneer|premier|top|renowned|trusted|strong|iconic|world[- ]class|dominant)\b/i;
// Old events and legal wording are printed facts too, but mislead when shown as today's business.
const HISTORY_WORDS = /\b(timeline|milestones?|our journey|journey so far|our history|key events|evolution)\b/i;
const LEGAL_PAGE = /forward[- ]looking|differ materially|safe harbou?r|disclaimer/i;
const PAST_EVENT = /\b(was|were|acquired|formed|incorporated|established|founded|demerged|merged|divested)\b/i;
const OUTLET_REACH = /\b(retail outlets|outlets|touch ?points|retailers|dealers|distributors|pin ?codes)\b/i;
const OWNS_OR_RUNS = /\b(has|have|owns|operates|runs)\b/i;

// A bare name on a chart does not show how it is linked to the company.
const GROUP_LINK = /\b(subsidiar(?:y|ies)|joint venture|jv|associate|arm|division|owned|stake|holding|invest(?:ment|ed)|parent|promot(?:er|ed)|apex|partner(?:ship)?|merged|amalgamated)\b/i;
const BRAND_LINK = /\b(brands?|labels?|our|by|own|owned|portfolio|platform|stores?|under|formats?|range)\b/i;
const QUALIFIER = /\b(incl(?:\.|udes|uding)?|excl(?:\.|udes|uding)?|except)\b/i;

/** A page listing years across a span of eight or more is a company history, whatever its title. */
export function isHistoryPage(text: string): boolean {
  const years = [...new Set((text.match(/\b(?:19[2-9]\d|20[0-4]\d)\b/g) || []).map(Number))];
  if (!years.length) return false;
  const span = Math.max(...years) - Math.min(...years);
  return (years.length >= 5 && span >= 8) || (HISTORY_WORDS.test(text) && years.length >= 3);
}

const COMMON = new Set("the a an its it this these they their in on at of and for with by to from as has have is are was were company group india indian limited ltd".split(" "));

export function checkFact(fact: DraftFact, companyName: string, pages: string[]): CheckedFact {
  const fail = (reason: string): CheckedFact => ({ ...fact, ok: false, reason });
  // Lists and charts have no sentence to copy: what it sells and where it is may be proven by
  // several passages (joined with " | ") on one page. Brands and group links never may.
  const parts = fact.quote.split(" | ").map(part => part.trim()).filter(Boolean);
  if (parts.length > 1 && !["business", "footprint"].includes(fact.topic)) return fail("needs one continuous passage");
  const page = parts.length > 1
    ? [fact.page, ...pages.map((_, index) => index + 1)].find(p => p >= 1 && p <= pages.length
        && parts.every(part => ` ${squash(pages[p - 1])} `.includes(` ${squash(part)} `))) ?? null
    : findQuotePage(fact.quote, pages, fact.page);
  if (!page) return fail("quote is not printed in the document");
  if (isHistoryPage(pages[page - 1])) return fail("from a company history page: may no longer be true");
  if (["brands", "group"].includes(fact.topic) && PAST_EVENT.test(fact.quote)) return fail("past event: does not show what is true today");
  if (fact.topic === "risk" && LEGAL_PAGE.test(pages[page - 1])) return fail("standard legal wording");
  if (fact.topic === "group" && !GROUP_LINK.test(fact.quote)) return fail("quote does not show the link to the company");
  if (fact.topic === "brands" && !BRAND_LINK.test(fact.quote)) return fail("quote does not show it is the company's brand");
  if (fact.topic === "brands" && /\b(limited|ltd|llp|llc|inc|gmbh)\b/i.test(fact.statement.replace(/^[^.]*?\b(?:limited|ltd)\b\.?/i, ""))) return fail("a company, not a brand");
  if (/\bowns?\b/i.test(fact.statement) && !/\bown(?:s|ed)?\b|100(?:\.0)?\s*%/i.test(fact.quote)) return fail("ownership is not stated in the quote");
  if (QUALIFIER.test(fact.quote) && !QUALIFIER.test(fact.statement)) return fail("leaves out an 'including' or 'excluding' note");
  if (OUTLET_REACH.test(fact.statement) && OWNS_OR_RUNS.test(fact.statement)) return fail("shops or dealers it reaches are not its own");
  if (RESULT_FIGURE.test(fact.statement)) return fail("results figure: only filings may supply these");
  const quote = squash(fact.quote), name = squash(companyName);
  const quoteWords = new Set(quote.split(" ")), nameWords = new Set(name.split(" "));
  const numbers = squashName(fact.statement, name).match(/\d[\d,]*(?:\.\d+)?/g) || [];
  const quoteNumbers = new Set((fact.quote.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(n => n.replace(/,/g, "")));
  const missingNumber = numbers.find(n => !quoteNumbers.has(n.replace(/,/g, "")));
  if (missingNumber) return fail(`number ${missingNumber} is not in the quote`);
  const words = fact.statement.split(/\s+/);
  for (let index = 0; index < words.length; index++) {
    const bare = words[index].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!/^\p{Lu}/u.test(bare)) continue;
    for (const part of squash(bare.replace(/['\u2019]s$/, "")).split(" ")) {
      if (!part || COMMON.has(part) || nameWords.has(part) || quoteWords.has(part)) continue;
      if (index === 0 && !/\p{Lu}/u.test(bare.slice(1))) continue; // ordinary sentence start
      return fail(`name "${bare}" is not in the quote`);
    }
  }
  const topic = fact.topic !== "risk" && SUPERLATIVE.test(fact.statement) ? "claim" : fact.topic;
  return { ...fact, topic, page, ok: true };
}

/** A document is used only when its opening pages name the company. */
export function documentNamesCompany(companyName: string, pages: string[]): boolean {
  const core = squash(companyName).replace(/\b(limited|ltd)\b/g, "").trim();
  return core.length > 2 && ` ${squash(pages.slice(0, 3).join(" "))} `.includes(` ${core} `);
}

/** The same passage is shown once, under the first topic that uses it. */
export function dropRepeats(facts: CheckedFact[]): CheckedFact[] {
  const topicOf = new Map<string, FactTopic>(), said = new Set<string>();
  return facts.filter(fact => {
    const quote = squash(fact.quote), statement = squash(fact.statement);
    const first = topicOf.get(quote) ?? fact.topic;
    topicOf.set(quote, first);
    if (first !== fact.topic || said.has(statement)) return false;
    said.add(statement);
    return true;
  });
}
