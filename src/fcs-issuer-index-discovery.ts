import type {GroundedDocumentCandidate} from './fcs-grounded-document-retrieval.ts';
import {decodeCodedLinkName} from './fcs-site-profiles.ts';

/** Renders a page in a browser (Firecrawl) and returns its final HTML, or null. */
export type RenderPage=(url:string)=>Promise<string|null>;

export type IssuerIndexOptions={
 /** Known results pages from the company's site profile: scanned first. */
 seedPages?:readonly string[];
 /** Browser rendering for result lists filled in by JavaScript. */
 render?:RenderPage;
 /** Always render the seed pages (profile says the lists load with JavaScript). */
 renderSeeds?:boolean;
 maxRenders?:number;
};

const RESULTS_WORDS=/result|financial|quarter|earning|q[1-4][\s_-]*fy|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:[\s_-]|%20)*20\d\d/i;
const MAX_PAGE_BYTES=4_000_000;
/** Investor pages that never list results (Bharat Forge rendered its AGM voting page: 19 Nov test). */
const GOVERNANCE_PAGE=/agm|egm|postal|ballot|voting|notice|polic|governance|iepf|shareholding|kyc|(?:^|[/_-])forms?(?:[/_-]|$)|regulation|disclosure|balance-sheet|profit-and-loss|annual-report|10-year/i;
/** Quarterly results pages first, then presentations and press releases. */
const renderOrder=(url:string)=>/quarter|result/i.test(url)?0:/presentation|earning/i.test(url)?1:/press|financial/i.test(url)?2:3;

/** Every link-like value in a page: <a href>, sitemap <loc>, quoted .pdf paths, coded download links. */
export function extractIndexLinks(html:string):{href:string;label:string}[]{
 const links=[...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].slice(0,800).map(match=>({href:match[1],label:match[2].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()}));
 links.push(...[...html.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)].slice(0,500).map(match=>({href:match[1],label:match[1]})));
 // Some results pages keep PDF paths in other attributes or scripts (e.g. a year
 // selector on shreecement.com), not in <a href>. Quoted .pdf paths count as links.
 links.push(...[...html.matchAll(/["']([^"'<>\s][^"'<>]*?\.pdf)(?:\\)?["']/gi)].slice(0,400).map(match=>{let href=match[1].replace(/\\\//g,'/');try{href=encodeURI(decodeURI(href));}catch{/* keep as printed */}return {href,label:match[1]};}));
 // Coded links (RailTel: download.php?f=<base64>): the file name is inside the code.
 for(const link of links){const decoded=decodeCodedLinkName(link.href.replace(/&amp;/g,'&'));if(decoded)link.label=`${link.label} ${decoded}`.trim();}
 return links;
}

/** Follow only links on already verified issuer hosts. No search/model, financial
 * inference, publication-date guesses, off-site CDN trust or score admission. */
export async function discoverIssuerIndexLinks(domains:readonly string[],fetchImpl:typeof fetch=fetch,options:IssuerIndexOptions={}) {
 const roots=domains.filter(domain=>/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)).slice(0,3);
 const trusted=(url:URL)=>url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&roots.some(root=>url.hostname===root||url.hostname.endsWith('.'+root));
 const diagnostics:{outcome:string;url:string;detail?:string}[]=[];
 const candidates=new Map<string,GroundedDocumentCandidate>();
 const visited=new Set<string>();
 const seeds=(options.seedPages||[]).filter(raw=>{try{return trusted(new URL(raw));}catch{return false;}});
 const queue=[...seeds.map(url=>({url,priority:300})),...roots.slice(0,2).flatMap(root=>[{url:`https://${root}/`,priority:100},{url:`https://${root}/sitemap.xml`,priority:10}])];
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),seeds.length?40_000:25_000);
 let requests=0;
 const maxRequests=seeds.length?12:8;
 const priority=(value:string)=>/investor|financial|quarter|earnings|results/i.test(value)?80:/presentation|annual.report/i.test(value)?50:0;
 /** Pages worth rendering if the plain scan finds no results file: investor/results pages seen. */
 const renderable:string[]=[...seeds];
 const consider=(links:{href:string;label:string}[],base:URL)=>{
  for(const link of links){
   try{
    const next=new URL(link.href.replace(/&amp;/g,'&'),base);next.hash='';
    // Plain http:// links on the company's own host are read over https (Sarda Energy's
    // results links are http://www.seml.co.in/...; the https copy is the same file: 19 Nov).
    if(next.protocol==='http:'&&!next.port&&roots.some(root=>next.hostname===root||next.hostname.endsWith('.'+root)))next.protocol='https:';
    if(!trusted(next))continue;
    const coded=decodeCodedLinkName(next.href);
    const rank=priority(next.href+' '+link.label);if(!rank)continue;
    const isPdf=/\.pdf$/i.test(next.pathname)||Boolean(coded&&/\.pdf\b/i.test(coded));
    if((isPdf||/financial|quarter|earnings|results/i.test(next.pathname))&&candidates.size<300)candidates.set(next.href,{uri:next.href,title:link.label||coded||'Issuer results link'});
    // A bare relative PDF path ("uploads/x.pdf") is often meant from the site root.
    if(/\.pdf$/i.test(next.pathname)&&!/^(?:\/|\.|https?:)/i.test(link.href)&&candidates.size<300){
     const fromRoot=new URL(link.href.replace(/&amp;/g,'&'),base.origin+'/');fromRoot.hash='';
     if(trusted(fromRoot))candidates.set(fromRoot.href,{uri:fromRoot.href,title:link.label||'Issuer results link'});
    }
    // Governance pages never list results; they used up Bharat Forge's page budget on 18 Nov.
    if(!isPdf&&!visited.has(next.href)&&queue.length<40)queue.push({url:next.href,priority:GOVERNANCE_PAGE.test(next.pathname)?5:rank+(/quarter|result/i.test(next.pathname)?20:0)});
    if(!isPdf&&/result|financial|quarter|earning|investor[\s_-]?presentation|press/i.test(next.pathname)&&!GOVERNANCE_PAGE.test(next.pathname)&&renderable.length<20&&!renderable.includes(next.href))renderable.push(next.href);
   }catch{/* Invalid or unrelated links have no source authority. */}
  }
 };
 try {
  while(queue.length&&requests<maxRequests&&!controller.signal.aborted) {
   queue.sort((a,b)=>b.priority-a.priority);const item=queue.shift()!;
   let url=new URL(item.url);if(visited.has(url.href)||!trusted(url))continue;
   visited.add(url.href);requests++;
   try {
    const response=await fetchImpl(url.href,{redirect:'manual',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8_000)]),headers:{Accept:'text/html,application/xml;q=0.9','User-Agent':'AlphaSynth-Official-Index/1.0'}});
    if(response.status>=300&&response.status<400){
     const next=new URL(response.headers.get('location')||'',url);await response.body?.cancel();
     // http:// redirects on the same company host are followed as https.
     if(next.protocol==='http:'&&roots.some(root=>next.hostname===root||next.hostname.endsWith('.'+root)))next.protocol='https:';
     if(trusted(next))queue.push({url:next.href,priority:item.priority});else diagnostics.push({outcome:'issuer_index_offsite_redirect_rejected',url:url.href,detail:next.href.slice(0,200)});continue;}
    if(!response.ok){await response.body?.cancel();diagnostics.push({outcome:'issuer_index_http_error',url:url.href,detail:String(response.status)});continue;}
    if(response.url&&response.url!==url.href){await response.body?.cancel();diagnostics.push({outcome:'issuer_index_unexpected_redirect',url:url.href});continue;}
    if(Number(response.headers.get('content-length')||0)>MAX_PAGE_BYTES){await response.body?.cancel();continue;}
    const reader=response.body?.getReader();if(!reader)continue;
    const chunks:Uint8Array[]=[];let size=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_PAGE_BYTES){await reader.cancel();throw Error('index_size_limit');}chunks.push(value);}}finally{reader.releaseLock();}
    const html=Buffer.concat(chunks.map(chunk=>Buffer.from(chunk))).toString('utf8');
    const links=extractIndexLinks(html);
    consider(links,url);
    diagnostics.push({outcome:'issuer_index_scanned',url:url.href,detail:`${links.length} links inspected`});
   }catch(error){
    const detail=error instanceof Error?error.message:String(error);
    diagnostics.push({outcome:'issuer_index_fetch_failed',url:url.href,detail});
    // Many company sites answer only on www. (asianpaints.com, biocon.com, rites.com: 18 Nov run).
    if(!url.hostname.startsWith('www.')&&url.pathname==='/'&&detail!=='index_size_limit'){
     const www=new URL(url.href);www.hostname=`www.${url.hostname}`;
     if(!visited.has(www.href))queue.push({url:www.href,priority:item.priority});
    }
   }
  }
 }finally{clearTimeout(timer);}
 // JavaScript-filled lists (Bharat Forge, Anupam Rasayan, IMFA, Nuvoco: 18 Nov run): render
 // the results pages in a browser when the profile says so or no results file was found.
 const weight=(c:GroundedDocumentCandidate)=>{const t=`${c.uri} ${c.title||''}`;return RESULTS_WORDS.test(t)?2:/presentation|press/i.test(t)?1:0;};
 const recent=(c:GroundedDocumentCandidate)=>{let t=`${c.uri} ${c.title||''}`;try{t=decodeURIComponent(t);}catch{/* keep */}return /20(2[6-9])|fy[\s_-]*2[67]/i.test(t);};
 const hasResultsFile=()=>[...candidates.values()].some(c=>{try{return (/\.pdf$/i.test(new URL(c.uri).pathname)||Boolean(decodeCodedLinkName(c.uri)))&&weight(c)===2&&recent(c);}catch{return false;}});
 if(options.render&&((options.renderSeeds&&seeds.length)||!hasResultsFile())){
  // Pages found inside a rendered page join the list, so a JavaScript home page can lead to its results page.
  const byOrder=(list:string[])=>[...list].sort((a,b)=>renderOrder(a)-renderOrder(b));
  const pages=options.renderSeeds&&seeds.length?[...seeds]:renderable.length?byOrder(renderable):roots.slice(0,1).map(root=>`https://www.${root.replace(/^www\./,'')}/`);
  const done=new Set<string>();
  for(let i=0;i<pages.length&&done.size<(options.maxRenders??3)&&!hasResultsFile();i++){
   const page=pages[i];if(done.has(page))continue;done.add(page);
   try{
    const html=await options.render(page);
    if(!html){diagnostics.push({outcome:'issuer_index_render_empty',url:page});continue;}
    const links=extractIndexLinks(html);
    consider(links,new URL(page));
    diagnostics.push({outcome:'issuer_index_rendered',url:page,detail:`${links.length} links inspected`});
    // Newly found results pages go next in line, ahead of weaker pages not yet rendered.
    const rest=byOrder([...pages.slice(i+1),...renderable.filter(extra=>!pages.includes(extra))]);
    pages.splice(i+1,pages.length,...rest);
   }catch(error){diagnostics.push({outcome:'issuer_index_render_failed',url:page,detail:error instanceof Error?error.message:String(error)});}
  }
 }
 // Results-like links first, so later results pages are not crowded out by earlier forms.
 const ordered=[...candidates.values()].map((c,i)=>({c,i})).sort((a,b)=>weight(b.c)-weight(a.c)||a.i-b.i).map(x=>x.c);
 return {candidates:ordered.slice(0,40),diagnostics};
}
