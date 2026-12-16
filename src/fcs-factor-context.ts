export type FcsFactor = 'earnings' | 'economics' | 'execution' | 'balance_sheet';

type SourceText = { sourceUrl: string; sourceDate: string | null; text: string };

const TERMS: Record<FcsFactor, RegExp> = {
  earnings: /\b(?:revenue|income|sales|profit|earnings|ebitda|eps|turnover)\b/gi,
  // Insurer terms added 1 Dec 2026 (VNB margin and combined ratio never reached the reader for HDFC Life / Star Health).
  economics: /\b(?:margin|realization|realisation|yield|spread|pricing|unit economics|ebitda|nim|vnb|value of new business|combined\s*ratio|claims?\s*ratio|loss\s*ratio|expense\s*ratio)\b/gi,
  // Segment tables, tonnage, despatches, occupancy and bookings added 19 Nov 2026: segment
  // tables and cement/steel volumes were never shown to the reader (Phase A, 20 of 28 missing Execution).
  execution: /\b(?:order book|order inflow|order backlog|orders? received|volumes?|capacity|utili[sz]ation|commissioning|delivery|deliveries|deal wins|contract value|market share|production|offtake|attrition|client additions|segments?|segmental|segment[- ]wise|despatch(?:es)?|dispatch(?:es)?|tonnes|tonnage|MT|MMT|LMT|KT|occupancy|RevPAR|ARR|bookings|pre-?sales|units sold|sold|subscribers|customers|ARPU|footfalls?|stores|cases)\b/gi,
  // Lender asset-quality terms added 1 Dec 2026: NBFC Reg 52(4) ratio tables print "Stage 3 Loan Assets to Gross
  // Loan Assets", "Gross/Net NPA" and OCR text often loses the space in "CapitalAdequacy"; none reached the reader before.
  balance_sheet: /\b(?:debt|equity|net worth|cash flow|cash and cash|liquidity|working capital|receivables|inventory|coverage|capital\s*adequacy|crar|asset quality|gnpa|nnpa|(?:gross|net)\s*npa|npas?|stage\s*(?:3|iii))\b/gi,
};

// Owner, 15 Dec 2026 (test only, FCS_WIDE_EXECUTION=true): product, region and channel splits for single-segment companies.
const WIDE_EXECUTION = /\b(?:(?:product|category|brand|geograph\w*|region\w*|channel|customer|industry|end[- ]?use\w*|vertical|revenue|sales)[- ]?(?:wise|mix|split|break[- ]?up|breakdown)|(?:revenue|sales)\s+(?:by|from)|exports?|domestic|international|overseas|rooms|beds|branches|outlets|dealers|distributors)\b/gi;
const wideExecution = () => typeof process !== 'undefined' && process.env.FCS_WIDE_EXECUTION === 'true';

/** Statement headings whose whole table is kept (labels and numbers may be printed in separate blocks). */
const STATEMENTS: Partial<Record<FcsFactor, RegExp>> = {
  // "Balance Sheet / Particulars / CONSOLIDATED / As at" (ITC, 19 Nov 2026): a few words may sit between.
  balance_sheet: /statement of (?:standalone |consolidated )?assets (?:and|&) liabilities|(?:consolidated |standalone )?balance sheet\b[^.]{0,60}?\bas (?:at|on)\b/gi,
  execution: /segment[- ]?wise (?:revenue|information)|segment (?:revenue|information|reporting|results)|operating segments?|operational highlights|key operating (?:metrics|parameters)/gi,
};

/** A retrieval aid, never evidence admission. The verifier still reads the full
 * original and checks exact values, periods, issuer, publication date and unit.
 * Keep metadata/header text and bounded local passages instead of repeating six
 * entire filings in each of four model calls. */
export function selectFcsFactorContext(documents: readonly SourceText[], factor: FcsFactor): SourceText[] {
  return documents.map(document => {
    const text = document.text;
    if (text.length <= 6000) return { ...document, text };
    const ranges: Array<[number, number]> = [[0, Math.min(1600, text.length)]];
    // PDF text often prints a statement's row labels first and its numbers ~1,500 characters
    // later; keyword windows then catch the labels without the numbers (TBO, Hero: 19 Nov 2026).
    // Keep each whole statement after its heading (at most two per document).
    const statements = STATEMENTS[factor] ? [...text.matchAll(new RegExp(STATEMENTS[factor]!.source, 'gi'))].slice(0, 2) : [];
    const statementRanges: Array<[number, number]> = statements.map(match => [match.index, Math.min(text.length, match.index + 5500)]);
    ranges.push(...statementRanges);
    const wide = factor === 'execution' && wideExecution();
    const pattern = new RegExp(wide ? `${TERMS[factor].source}|${WIDE_EXECUTION.source}` : TERMS[factor].source, 'gi');
    const candidates: Array<{ start: number; end: number; score: number }> = [];
    for (const match of text.matchAll(pattern)) {
      if (candidates.length >= (wide ? 600 : 250)) break;
      const start = Math.max(0, match.index - 350);
      const end = Math.min(text.length, match.index + 850);
      const passage = text.slice(start, end);
      // Financial tables are numerically dense. Rank those above repeated
      // narrative mentions, then retain source order in the final prompt.
      const numbers = [...passage.matchAll(/(?<![\w])\d[\d,]*(?:\.\d+)?%?/g)].length;
      const dates = [...passage.matchAll(/\b(?:20\d{2}|\d{1,2}[-./]\d{1,2}[-./]20\d{2})\b/g)].length;
      // Lender asset quality (1 Dec 2026): ratio tables ranked behind number-dense debt/coverage passages and were
      // cut by the window limit (Manappuram Reg 52(4) table ranked 26th). Rank passages naming it first.
      const assetQuality = (factor === 'balance_sheet' && /stage\s*(?:3|iii)\b|\bg?n?npa\b|(?:gross|net)\s*npa|capital\s*adequacy|\bcrar\b/i.test(passage))
        // Same for insurer economics: VNB margin / combined ratio tables ranked behind other margin passages.
        || (factor === 'economics' && /\bvnb\b|value of new business|combined\s*ratio/i.test(passage)) ? 40 : 0;
      candidates.push({ start, end, score: Math.min(numbers, 30) + Math.min(dates, 5) * 2 + assetQuality
        + (wide && new RegExp(WIDE_EXECUTION.source, 'i').test(passage) && numbers >= 4 ? 15 : 0) });
    }
    candidates.sort((a, b) => b.score - a.score || a.start - b.start);
    ranges.push(...candidates.slice(0, factor === 'execution' ? (wide ? 24 : 16) : 12).map(({ start, end }): [number, number] => [start, end]));
    // If the issuer uses unfamiliar labels, expose both ends rather than an
    // empty context. This does not grant any exemption from source verification.
    if (ranges.length === 1) ranges.push([Math.max(0, text.length - 2400), text.length]);
    ranges.sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [];
    for (const [start, end] of ranges) {
      const previous = merged.at(-1);
      if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
      else merged.push([start, end]);
    }
    const selected = merged.map(([start, end]) => text.slice(start, end)).join('\n[Unrelated filing text omitted]\n');
    return { ...document, text: selected.slice(0, wide ? 26000 : (factor === 'execution' || factor === 'balance_sheet') ? 16000 : 12000) };
  });
}
