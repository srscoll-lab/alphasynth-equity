import fs from 'fs';const R=f=>JSON.parse(fs.readFileSync(f));
const src=fs.readFileSync('scripts/build-fcs-research-batch.ts','utf8');
const sets=[...src.matchAll(/summary: "([^"]+)"(?:, scores: "([^"]+)")?, q0: "([^"]+)", fill0: "([^"]+)"/g)].map(m=>({sum:m[1],scores:m[2],q0:m[3],fill:m[4]}));
const live=new Map(R('public/data/fcs-research-batch-20261130.json').companies.map(c=>[c.symbol,c]));
const wrong=R('output/wrong-owner-1215.json').wrong;
const key=u=>decodeURIComponent(String(u).split('/').pop()).toLowerCase();
const W=new Set(Object.values(wrong).flat().map(e=>e.k));['waareertl_19102026182512_presentation-s.pdf','grinfra_04112026191744_financial_results_q2_dsc04112026.pdf'].forEach(k=>W.add(k));
fs.rmSync('output/tmp-livefix',{recursive:true,force:true});
for(const s of ['BEL','BSE','POWERINDIA','APOLLO','ETHOSLTD','HCC','KNRCON','CELLO','ORIENTCEM']){
 const c=live.get(s);console.log('\n##',s,'live',c.fcsScore,c.provisional?'prov':'',c.lifecycle||'-',c.factors.map(f=>f.factor+':'+f.source).join(' ').slice(0,300));
 for(const t of sets){const has=d=>fs.existsSync(d+'/raw')&&fs.readdirSync(d+'/raw').filter(f=>f.startsWith(s+'-20'));
  const x=has(t.q0);if(!x||!x.length)continue;let sc=null;if(t.scores&&fs.existsSync(t.scores))sc=R(t.scores).find(y=>y.symbol===s);
  const fl=has(t.fill)||[];console.log('  set',t.q0,'score',sc?.fcs,'fill',t.fill,fl.length);
  const A=`output/tmp-livefix/${t.q0.replace(/\W/g,'_')}`;fs.mkdirSync(A+'/x/raw',{recursive:true});fs.mkdirSync(A+'/w/raw',{recursive:true});
  for(const f of x)fs.copyFileSync(t.q0+'/raw/'+f,A+'/x/raw/'+f);
  const put=(d,f)=>{const j=R(d+'/raw/'+f),p=j.payload;if(p){const bad=new Set((p.documents||[]).filter(d=>W.has(key(d.source_url))||(s==='ORIENTCEM'&&/orientbell|bell/i.test(d.source_url))).map(d=>d.document_id));const n=p.candidates?.length;p.candidates=(p.candidates||[]).filter(c=>!bad.has(c.previous_document_id)&&!bad.has(c.current_document_id));const ids=new Set(p.candidates.map(c=>c.candidate_id));p.validations=(p.validations||[]).filter(v=>ids.has(v.candidate_id));console.log('   ',d,f.slice(0,28),'removed',n-p.candidates.length,'kept exec',p.candidates.filter(c=>c.factor_id=='execution').map(c=>c.canonical_metric_id+' '+c.previous_canonical_value+'->'+c.current_canonical_value+' '+c.current_period.end_date).join('; '))}fs.writeFileSync(A+'/w/raw/'+f,JSON.stringify(j))};
  for(const f of fl)put(t.fill,f);for(const f of fs.readdirSync('output/fcs-nse-pres-livefix-q0/raw').filter(f=>f.startsWith(s+'-20')))put('output/fcs-nse-pres-livefix-q0',f);
  for(const d of ['x','w'])fs.writeFileSync(A+'/'+d+'/state.json',JSON.stringify({results:Object.fromEntries([...new Set(fs.readdirSync(A+'/x/raw').map(f=>f.replace(/-20\d\d-.*/,'')))].map(k=>[k,{}]))}));
 }}
