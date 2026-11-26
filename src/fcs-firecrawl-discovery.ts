import type {GroundedDocumentCandidate} from './fcs-grounded-document-retrieval.ts';
import {latestHalfYearEnd,previousQuarterEnd} from './fcs-guidance-grade.ts';
import {unglueMarkdownLinks} from './fcs-metadata-source-candidates.ts';
import {isNseResultsFiling,latestNseResultsQuarter,parseNseStructuredFilingUrl,sameQuarterPriorYear} from './fcs-nse-structured-filings.ts';

type Search = (query:string, options:any)=>Promise<any>;
type Discovery = {candidates:GroundedDocumentCandidate[];diagnostics:any[]};
const cache=new Map<string,{expires:number;promise:Promise<Discovery>}>();

/** Search results provide URLs only. Actual originals still pass the normal
 * download, issuer, publication-date, period and numeric evidence checks. */
export async function discoverFirecrawlFcsSources(input:{companyName:string;ticker:string;cutoff:string;targetPeriodEnd?:string|null;trustedIssuerDomains:readonly string[];search:Search;companyOnly?:boolean}):Promise<Discovery>{
  const domains=[...new Set(input.trustedIssuerDomains.filter(d=>/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(d)))];
  if(input.companyOnly)return discoverCompanyWebsiteSources({...input,domains});
  const key=JSON.stringify([input.ticker,input.companyName,input.cutoff,input.targetPeriodEnd,domains]);
  const old=cache.get(key);if(old&&old.expires>Date.now())return old.promise;
  const promise=(async():Promise<Discovery>=>{
    const year=Number((input.targetPeriodEnd||input.cutoff).slice(0,4));
    const scope=(domains.length?domains:['nsearchives.nseindia.com','bseindia.com']).map(d=>`site:${d}`).join(' OR ');
    const query=`${input.companyName} ${input.ticker} (${scope}) quarterly financial results earnings presentation ${input.targetPeriodEnd||year} pdf`;
    try {
      const searches=await Promise.allSettled([
        input.search(query,{limit:8,sources:['web'],timeout:30000}),
        // Search each comparison year independently. Combining two years and
        // several finance terms buried the exchange's structured HTML filings.
        // "IndAS" keeps results filings ahead of governance filings, which hold no results.
        input.search(`site:nsearchives.nseindia.com/corporate/ixbrl/ "${input.ticker}" "Integrated Filing" IndAS ${year}`,{limit:8,sources:['web'],timeout:30000}),
        input.search(`site:nsearchives.nseindia.com/corporate/ixbrl/ "${input.ticker}" "Integrated Filing" IndAS ${year-1}`,{limit:8,sources:['web'],timeout:30000}),
      ]);
      const rowsOf=(settled:PromiseSettledResult<any>[])=>settled.flatMap(result=>result.status==='fulfilled'
        ? Array.isArray(result.value?.web)?result.value.web:Array.isArray(result.value?.data?.web)?result.value.data.web:[] : []);
      const rows=rowsOf(searches);
      // Each NSE results filing prints one quarter, so the same quarter a year earlier
      // needs its own filing. If search missed it, ask once for that quarter's end date,
      // which the filing prints as "Date of end of reporting period | dd-mm-yyyy".
      let searchCalls=3;
      const urlsIn=(list:any[])=>list.flatMap(row=>unglueMarkdownLinks(`${row.url||''}\n${String(row.description||'').slice(0,100000)}`).match(/https:\/\/[^\s<>"']+/gi)||[]).map(url=>url.replace(/[),.;\]*]+$/g,''));
      const current=latestNseResultsQuarter(urlsIn(rows),input.cutoff);
      if(current){
        const yearAgo=sameQuarterPriorYear(current);
        const haveYearAgo=urlsIn(rows).some(url=>{const filing=parseNseStructuredFilingUrl(url);return isNseResultsFiling(filing)&&filing!.quarterEnd===yearAgo;});
        if(!haveYearAgo){
          const printed=`${yearAgo.slice(8,10)}-${yearAgo.slice(5,7)}-${yearAgo.slice(0,4)}`;
          searchCalls++;
          rows.push(...rowsOf(await Promise.allSettled([input.search(`site:nsearchives.nseindia.com/corporate/ixbrl/ "${input.ticker}" "Integrated Filing" IndAS "${printed}"`,{limit:8,sources:['web'],timeout:30000})])));
        }
      }
      const found=new Map<string,GroundedDocumentCandidate>();
      const allowed=[...domains,'nsearchives.nseindia.com','archives.nseindia.com','bseindia.com','nseindia.com'];
      for(const row of rows.slice(0,32)){
        // Inspect links throughout bounded results, including links near the end
        // of a chronological investor index. Search prose is never evidence.
        const text=`${row.url||''}\n${String(row.description||'').slice(0,100000)}`;
        for(const match of unglueMarkdownLinks(text).matchAll(/https:\/\/[^\s<>"']+/gi)){
          try{
            const url=new URL(match[0].replace(/[),.;\]*]+$/g,''));
            if(url.username||url.password||url.port||!allowed.some(d=>url.hostname===d||url.hostname.endsWith('.'+d)))continue;
            url.hash='';
            if(/\.(zip|mp3|mp4|gif|png|jpg)$/i.test(url.pathname))continue;
            found.set(url.href,{uri:url.href,title:String(row.title||'Official financial document URL').slice(0,200)});
          }catch{/* Invalid URL is not a source. */}
        }
      }
      const rank=(item:GroundedDocumentCandidate)=>{
        const url=decodeURIComponent(item.uri);const years=[...url.matchAll(/20\d{2}/g)].map(m=>Number(m[0])).filter(y=>y<=year+1);
        const fiscal=url.match(/\/(20\d{2})-\d{2}\/q([1-4])[-_/]/i);
        const q=fiscal?Number(fiscal[2]):0;
        const end=fiscal?`${Number(fiscal[1])+(q===4?1:0)}-${String(q===4?3:q*3+3).padStart(2,'0')}-${q===1||q===2?'30':'31'}`:'';
        return (/nsearchives\.nseindia\.com\/corporate\/ixbrl\//i.test(url)?200000000:0)+(/\.pdf(?:\?|$)/i.test(url)?100000000:0)+(input.targetPeriodEnd&&end===input.targetPeriodEnd?1000000000:0)+(end?Number(end.replaceAll('-','')):(years.length?Math.max(...years):0)*10000)+(/earning.*presentation/i.test(url)?10:0);
      };
      const candidates=[...found.values()].sort((a,b)=>rank(b)-rank(a)).slice(0,24);
      return {candidates,diagnostics:[{outcome:'firecrawl_official_url_discovery',search_calls:searchCalls,result_count:rows.length,candidate_count:candidates.length}]};
    }catch{return {candidates:[],diagnostics:[{outcome:'firecrawl_discovery_unavailable'}]};}
  })();
  if(cache.size>=100)cache.delete(cache.keys().next().value!);
  cache.set(key,{expires:Date.now()+6*60*60*1000,promise});
  const result=await promise;
  if(!result.candidates.length)cache.delete(key);
  return result;
}

const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];

/** Latest quarter end at least 30 days before the cutoff (results take weeks to publish). */
export function latestResultsQuarterEnd(cutoff:string):string{
  const limit=new Date(Date.parse(`${cutoff}T00:00:00Z`)-30*86_400_000);
  let year=limit.getUTCFullYear();let month=limit.getUTCMonth()+1;
  while(![3,6,9,12].includes(month)){month--;if(!month){month=12;year--;}}
  const lastDay=new Date(Date.UTC(year,month,0)).getUTCDate();
  const end=`${year}-${String(month).padStart(2,'0')}-${lastDay}`;
  if(end<=limit.toISOString().slice(0,10))return end;
  month-=3;if(month<=0){month+=12;year--;}
  return `${year}-${String(month).padStart(2,'0')}-${new Date(Date.UTC(year,month,0)).getUTCDate()}`;
}

/** Indian fiscal quarter (April-March year): 2026-09-30 is Q2 FY27. */
export function fiscalQuarterOf(quarterEnd:string):{q:number;fy:string}{
  const month=Number(quarterEnd.slice(5,7));const year=Number(quarterEnd.slice(0,4));
  const q=month===3?4:month/3-1;const fy=month===3?year:year+1;
  return {q,fy:String(fy%100).padStart(2,'0')};
}

/** Governance papers, forms, tenders and notices hold no results (40-company run, 18 Nov 2026). */
const NOT_RESULTS=/(^|[^a-z])forms?([^a-z]|$)|nomination|kyc|isr[\s_-]?\d|polic(y|ies)|code[\s_-]of|notice|postal|unclaimed|transfer|iepf|feature|newsletter|csr|brsr|sustainab|esg|caution|fly[\s_-]?ash|at[\s_-]a[\s_-]glance|our[\s_-]products|brochure|catalog|tender|eoi|recruit|career|memorandum|articles[\s_-]of|moa|tripartite|appointment|familiari[sz]ation|details[\s_-]?of[\s_-]?shares|certificate|regulation[\s_-]?74|reconciliation|qip|allot|lrr|newspaper|publication|scrutini[sz]er|voting|agm|egm|dividend|letter[\s_-]of[\s_-]offer|prospectus|rights[\s_-]issue|intimation[\s_-]of[\s_-]record/;
/** True for a document name that is clearly not a results filing, presentation or press release. */
export function isNonResultsDocument(uri:string,title=''):boolean{
  let text='';try{text=`${decodeURIComponent(uri)} ${title}`.toLowerCase();}catch{text=`${uri} ${title}`.toLowerCase();}
  return NOT_RESULTS.test(text);
}

/** Company documents for the target quarter first: fiscal label ("Q2 FY27"), then month/year, PDF, results words. */
export function rankCompanyCandidates<T extends {uri:string;title?:string}>(items:T[],quarterEnd:string):T[]{
  const fiscal=fiscalQuarterOf(quarterEnd);
  const year=quarterEnd.slice(0,4);const month=MONTHS[Number(quarterEnd.slice(5,7))-1].toLowerCase();
  const rank=(item:T)=>{
    let text='';try{text=`${decodeURIComponent(item.uri)} ${item.title||''}`.toLowerCase();}catch{text=`${item.uri} ${item.title||''}`.toLowerCase();}
    // "Q2 FY 2026-27" / "Q2 FY26-27" name fiscal 2027 (Carborundum, 19 Nov 2026): read as "q2 fy27".
    const fiscalText=text.replace(/fy[\s_'-]*(?:20)?(\d{2})[\s_]*[-–/][\s_]*(?:20)?(\d{2})(?!\d)/g,(m,a,b)=>Number(b)===(Number(a)+1)%100?`fy${b}`:m);
    // Fiscal-quarter labels: the target quarter leads, then the quarter before (the allowed fallback when
    // the latest is not posted yet: Bharat Forge's newest file on 19 Nov was Q1 FY27); any other quarter sinks.
    const labels=[...fiscalText.matchAll(/q([1-4])[\s_-]*(?:fy)?[\s_'-]*(?:20)?(\d{2})(?!\d)/g)].map(m=>`${m[1]}-${m[2]}`);
    const priorFiscal=fiscalQuarterOf(previousQuarterEnd(quarterEnd));
    const fiscalScore=labels.length?(labels.includes(`${fiscal.q}-${fiscal.fy}`)?300:labels.includes(`${priorFiscal.q}-${priorFiscal.fy}`)?150:-150):0;
    const years=[...text.matchAll(/20(\d{2})/g)].map(m=>Number(m[1]));
    // Files two or more years old sink hard (Apollo Tyres' 2019-21 September results took reading slots: 19 Nov 2026).
    const newest=years.length?Math.max(...years):0;
    const staleYear=!years.length?0:newest<=Number(year.slice(2))-2?-350:newest<Number(year.slice(2))?-100:0;
    // Annual reports and recruitment "results" are not quarterly results (Nuvoco, RITES: 19 Nov 2026).
    const notQuarterly=/annual[\s_-]?report|integrated[\s_-]?report|vacanc|recruit|exam|interview|walk[\s_-]?in/.test(text)?-400:0;
    // Shareholder forms, policies and notices hold no results.
    // "September 2026", "Sep-26", "30_09_2026": the target quarter's own month and year together.
    const named=(q:string)=>{const y=q.slice(2,4);const m=MONTHS[Number(q.slice(5,7))-1].toLowerCase().slice(0,3);
      return new RegExp(`${m}[a-z]*[\\s_,.-]*(?:20)?${y}(?!\\d)|3[01][\\s_.-]*${q.slice(5,7)}[\\s_.-]*(?:20)?${y}(?!\\d)`).test(text);};
    // Fallbacks: the quarter before (if the latest is not posted yet) and the half-year balance sheet.
    const prior=previousQuarterEnd(quarterEnd);
    const monthYear=named(quarterEnd)?250:named(prior)?150:named(latestHalfYearEnd(prior))?120:0;
    // Governance papers, forms, tenders and notices hold no results (40-company run, 18 Nov 2026:
    // Bharat Forge's memorandum, RailTel's tenders and Anant Raj's KYC forms crowded out the results).
    const notResults=NOT_RESULTS.test(text)?-600:0;
    // Results statements, presentations and earnings press releases are what FCS reads.
    const resultsLike=/result|presentation|earnings|financial[\s_-]?(statement|highlight|performance)|press[\s_-]?release|investor[\s_-]?(update|pres)|q[1-4][\s_-]*fy|quarterly|fact[\s_-]?sheet|operational[\s_-]?highlight/.test(text)?200:0;
    return monthYear+notResults+notQuarterly+resultsLike+fiscalScore+staleYear+(/\.pdf(?:\?|$)/i.test(item.uri)?100:0)+(/result|financial/.test(text)?40:0)+(/presentation/.test(text)?30:0)
      +(text.includes(year)?20:0)+(text.includes(month)||text.includes(month.slice(0,3))?20:0)+(/press|release/.test(text)?10:0);
  };
  return items.map((item,index)=>({item,index,score:rank(item)})).sort((a,b)=>b.score-a.score||a.index-b.index).map(x=>x.item);
}

/** Guidance-grade route (18 Nov 2026): the company's own website only, never NSE or BSE. */
async function discoverCompanyWebsiteSources(input:{companyName:string;ticker:string;cutoff:string;targetPeriodEnd?:string|null;domains:string[];search:Search}):Promise<Discovery>{
  if(!input.domains.length)return {candidates:[],diagnostics:[{outcome:'company_website_discovery_no_domain'}]};
  const quarterEnd=input.targetPeriodEnd||latestResultsQuarterEnd(input.cutoff);
  const label=`${MONTHS[Number(quarterEnd.slice(5,7))-1]} ${quarterEnd.slice(0,4)}`;
  const scope=input.domains.map(d=>`site:${d}`).join(' OR ');
  const fiscal=fiscalQuarterOf(quarterEnd);
  const queries=[
    `${input.companyName} (${scope}) financial results quarter ended ${label} pdf`,
    `${input.companyName} (${scope}) investor presentation ${label}`,
    `${input.companyName} (${scope}) press release results ${label}`,
    // Indian companies usually name result files by fiscal quarter, e.g. "Q2 FY27".
    `${input.companyName} (${scope}) Q${fiscal.q} FY${fiscal.fy} results`,
  ];
  try{
    const settled=await Promise.allSettled(queries.map(q=>input.search(q,{limit:8,sources:['web'],timeout:30000})));
    const rows=settled.flatMap(r=>r.status==='fulfilled'?(Array.isArray(r.value?.web)?r.value.web:Array.isArray(r.value?.data?.web)?r.value.data.web:[]):[]);
    const found=new Map<string,GroundedDocumentCandidate>();
    for(const row of rows.slice(0,32)){
      const text=`${row.url||''}\n${String(row.description||'').slice(0,100000)}`;
      for(const match of unglueMarkdownLinks(text).matchAll(/https:\/\/[^\s<>"']+/gi)){
        try{
          const url=new URL(match[0].replace(/[),.;\]*]+$/g,''));
          if(url.username||url.password||url.port)continue;
          if(!input.domains.some(d=>url.hostname===d||url.hostname.endsWith('.'+d)))continue;
          if(/(^|\.)(nseindia|bseindia)\.com$/i.test(url.hostname))continue;
          url.hash='';
          if(/\.(zip|mp3|mp4|gif|png|jpg|jpeg|svg|css|js)$/i.test(url.pathname))continue;
          found.set(url.href,{uri:url.href,title:String(row.title||'Company financial document').slice(0,200)});
        }catch{/* Invalid URL is not a source. */}
      }
    }
    const candidates=rankCompanyCandidates([...found.values()],quarterEnd).slice(0,24);
    return {candidates,diagnostics:[{outcome:'company_website_discovery',quarter_end:quarterEnd,search_calls:queries.length,result_count:rows.length,candidate_count:candidates.length}]};
  }catch{return {candidates:[],diagnostics:[{outcome:'company_website_discovery_unavailable'}]};}
}
