import fs from 'fs';import path from 'path';
const C='output/nse-announcements-cache/';const key=u=>decodeURIComponent(String(u).split('/').pop()).toLowerCase();
const lists={};const own=s=>{if(!(s in lists)){const f=C+s+'.json';lists[s]=fs.existsSync(f)?new Set(JSON.parse(fs.readFileSync(f)).map(r=>key(r.url))):null}return lists[s]};
const where={};for(const f of fs.readdirSync(C)){const s=f.replace('.json','');for(const k of own(s)||[])(where[k]??=new Set()).add(s)}
const batch=JSON.parse(fs.readFileSync('public/data/fcs-research-batch-20261130.json')).companies;const live=new Set(batch.map(c=>c.symbol));
let ok=0,nolist=new Set(),old={},wrong={};
for(const dir of fs.readdirSync('output')){const raw=path.join('output',dir,'raw');if(!fs.existsSync(raw)||/quarantine/.test(dir))continue;
 for(const f of fs.readdirSync(raw)){if(!f.endsWith('.json'))continue;let p;try{p=JSON.parse(fs.readFileSync(path.join(raw,f))).payload||{}}catch{continue}
  const s=f.replace(/-20\d\d-.*$/,'');for(const d of p.documents||[]){if(!/nsearchives/.test(d.source_url||''))continue;const u=(p.candidates||[]).filter(c=>[c.previous_document_id,c.current_document_id].includes(d.document_id));if(!u.length)continue;
   const k=key(d.source_url);if(own(s)?.has(k)){ok++;continue}
   const o=[...(where[k]||[])];const e={s,live:live.has(s),dir,k,o,cur:u.some(c=>c.current_document_id===d.document_id),f:[...new Set(u.map(c=>c.factor_id))].join('+'),v:u.slice(0,3).map(c=>`${c.canonical_metric_id} ${c.previous_canonical_value}->${c.current_canonical_value}`).join('; ')};
   if(o.length)(wrong[s]??=[]).push(e);else if(!own(s))nolist.add(s+(live.has(s)?'*':''));else(old[s]??=[]).push(e)}}}
console.log('own listing confirms',ok);
console.log('\nBELONGS TO ANOTHER COMPANY',Object.keys(wrong).length);for(const a of Object.values(wrong))for(const e of a)console.log(e.s+(e.live?'*':''),e.dir,'owner',e.o.join('/'),'|',e.k.slice(0,50),'|',e.f,'|',e.v);
console.log('\nNOT IN OWN LIST, owner unknown',Object.keys(old).length);for(const a of Object.values(old))for(const e of a)console.log(e.s+(e.live?'*':''),e.dir,'|',e.k.slice(0,60),'|',e.f,'|',e.v.slice(0,110));
console.log('\nno listing cached',nolist.size,[...nolist].join(' '));
fs.writeFileSync('output/wrong-owner-1215.json',JSON.stringify({wrong,old},null,1));
