import assert from 'node:assert/strict';
import {discoverFirecrawlFcsSources} from '../src/fcs-firecrawl-discovery.ts';
let calls=0;
const input={ticker:'TEST',companyName:'Test Limited',cutoff:'2026-10-08',trustedIssuerDomains:['issuer.example'],search:async(_query:string,options:any)=>{
  calls++;assert.equal(options.limit,8);assert.equal(options.scrapeOptions,undefined);
  return {web:[{url:'https://issuer.example/investors',description:'https://issuer.example/2024/results.pdf '+ 'x'.repeat(25000)+' [Latest](https://issuer.example/2026/results.pdf) https://issuer.example.evil.com/fake.pdf https://user:pw@issuer.example/private.pdf https://issuer.example:8443/private.pdf'}]};
}};
const first=await discoverFirecrawlFcsSources(input);
assert.equal(first.candidates[0].uri,'https://issuer.example/2026/results.pdf');
assert.equal(first.candidates.length,3);
await discoverFirecrawlFcsSources(input);assert.equal(calls,3);
const structured=await discoverFirecrawlFcsSources({...input,ticker:'STRUCTURED',search:async(query:string)=>({web:[{url:query.includes('/ixbrl/')?'https://nsearchives.nseindia.com/corporate/ixbrl/example.html':'https://issuer.example/2026/results.pdf'}]})});
assert.equal(structured.candidates[0].uri,'https://nsearchives.nseindia.com/corporate/ixbrl/example.html');
const years:string[]=[];
await discoverFirecrawlFcsSources({...input,ticker:'YEARS',search:async(query:string)=>{years.push(query);return {web:[]};}});
assert(years.some(query=>query.includes('"YEARS"')&&query.includes('2026')));
assert(years.some(query=>query.includes('"YEARS"')&&query.includes('2025')));
const failed=await discoverFirecrawlFcsSources({...input,ticker:'FAIL',search:async()=>{throw Error('secret provider details');}});
assert.equal(failed.candidates.length,0);assert(!JSON.stringify(failed).includes('secret'));
// NSE results filings print one quarter each: when the same quarter a year earlier is missing,
// one more search asks for that quarter's printed end date; governance filings are not results.
const nse=(name:string)=>`https://nsearchives.nseindia.com/corporate/ixbrl/INTEGRATED_FILING_${name}_iXBRL_WEB.html`;
const pairQueries:string[]=[];
const pair=await discoverFirecrawlFcsSources({...input,ticker:'PAIR',cutoff:'2026-11-18',search:async(query:string)=>{pairQueries.push(query);
  return {web:query.includes('"30-09-2025"')?[{url:nse('INDAS_122630_29102025143014')}]:[{url:nse('GOVERNANCE_201109_14102026160346')},{url:nse('INDAS_203666_23102026185843')+')'}]};}});
assert.equal(pairQueries.length,4);
assert(pairQueries.slice(1,3).every(query=>query.includes('IndAS')));
assert(pairQueries[3].includes('"PAIR"')&&pairQueries[3].includes('"30-09-2025"'));
assert(pair.candidates.some(c=>c.uri===nse('INDAS_122630_29102025143014')));
assert.equal(pair.diagnostics[0].search_calls,4);
const complete:string[]=[];
await discoverFirecrawlFcsSources({...input,ticker:'COMPLETE',cutoff:'2026-11-18',search:async(query:string)=>{complete.push(query);
  return {web:[{url:nse('INDAS_203666_23102026185843')},{url:nse('INDAS_122630_29102025143014')}]};}});
assert.equal(complete.length,3,'no extra search when the year-ago filing is already found');
console.log('Firecrawl discovery: bounded search, late index links, host validation, ordering, cache and safe failure passed.');
// Guidance-grade route (18 Nov 2026): company website only, NSE and BSE links dropped.
{
  const {latestResultsQuarterEnd}=await import('../src/fcs-firecrawl-discovery.ts');
  assert.equal(latestResultsQuarterEnd('2026-11-18'),'2026-09-30');
  assert.equal(latestResultsQuarterEnd('2026-10-31'),'2026-09-30');
  assert.equal(latestResultsQuarterEnd('2026-10-15'),'2026-06-30');
  const queries:string[]=[];
  const company=await discoverFirecrawlFcsSources({...input,ticker:'COMPANYONLY',cutoff:'2026-11-18',companyOnly:true,search:async(query:string)=>{queries.push(query);
    return {web:[{url:'https://issuer.example/q2-results-september-2026.pdf',description:'https://nsearchives.nseindia.com/corporate/ixbrl/x.html https://www.bseindia.com/x.pdf https://other.example/x.pdf'}]};}});
  assert.equal(queries.length,4);assert(queries.every(q=>q.includes('site:issuer.example')&&!q.includes('nseindia')));assert(queries.some(q=>q.includes('Q2 FY27')));
  assert.deepEqual(company.candidates.map(c=>c.uri),['https://issuer.example/q2-results-september-2026.pdf']);
  const none=await discoverFirecrawlFcsSources({...input,ticker:'NODOMAIN',trustedIssuerDomains:[],companyOnly:true});
  assert.equal(none.candidates.length,0);
  console.log('Company-website-only discovery passed.');
}
{
  const {fiscalQuarterOf}=await import('../src/fcs-firecrawl-discovery.ts');
  assert.deepEqual(fiscalQuarterOf('2026-09-30'),{q:2,fy:'27'});
  assert.deepEqual(fiscalQuarterOf('2026-03-31'),{q:4,fy:'26'});
  assert.deepEqual(fiscalQuarterOf('2025-12-31'),{q:3,fy:'26'});
  // The target fiscal quarter's file outranks older press releases (SHREECEM, 18 Nov 2026).
  const ranked=await discoverFirecrawlFcsSources({...input,ticker:'FISCAL',cutoff:'2026-11-18',companyOnly:true,search:async()=>({web:[{url:'https://issuer.example/SCLQ426Pressrelease05052026.pdf'},{url:'https://issuer.example/March_2025.pdf'},{url:'https://issuer.example/SCLPressReleaseQ2FY27.pdf'}]})});
  assert.equal(ranked.candidates[0].uri,'https://issuer.example/SCLPressReleaseQ2FY27.pdf');
  console.log('Fiscal-quarter ranking passed.');
}
{
  const ranked=rankCompanyCandidates([{uri:'https://x.com/Fly-ash-returns-September-2026.pdf'},{uri:'https://x.com/Caution-Notice.pdf'},{uri:'https://x.com/Investor-Presentation-Q2-FY27.pdf'}],'2026-09-30');
  assert.equal(ranked[0].uri,'https://x.com/Investor-Presentation-Q2-FY27.pdf');
  console.log('Non-results documents rank last.');
}
import {rankCompanyCandidates} from '../src/fcs-firecrawl-discovery.ts';
{
  const ranked=rankCompanyCandidates(['Memorandum-of-Association.pdf','Details-of-Shares.pdf','Q2-FY27-Investor-Presentation.pdf','model-tripartite-agreement.pdf','Form ISR-1.pdf','Performance-Highlights-Q2FY27.pdf'].map(f=>({uri:'https://x.com/'+f})),'2026-09-30');
  assert.deepEqual(ranked.slice(0,2).map(c=>c.uri.split('/').pop()).sort(),['Performance-Highlights-Q2FY27.pdf','Q2-FY27-Investor-Presentation.pdf']);
  console.log('Governance papers rank below results (40-company run).');
}
