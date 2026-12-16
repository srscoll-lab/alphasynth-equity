import fs from 'fs';const R=f=>JSON.parse(fs.readFileSync(f));
const s=R('output/fcs-xbrl-band1500/q0/scores.json'),w=R('output/fcs-web-band1500-q0/scores.json'),L=R('output/fcs-lifecycle-band1500-summary.json');
const live=new Set(R('public/data/fcs-research-batch-20261130.json').companies.map(c=>c.symbol));
const band=fs.readFileSync('output/band1500-symbols.txt','utf8').split(/\s+/).filter(Boolean);
const m=new Map();for(const x of w)m.set(x.symbol,x);for(const x of s){const o=m.get(x.symbol);if(!o||x.publishable||x.provisional_fcs!=null||!o.publishable)m.set(x.symbol,x)}
const life=new Map(L.map(x=>[x.symbol,x]));
const st=x=>!x?'none':x.publishable?'four':x.provisional_fcs!=null?'prov':'no';
const rows=band.map(b=>({b,live:live.has(b),st:st(m.get(b)),fcs:m.get(b)?.publishable?m.get(b).fcs:m.get(b)?.provisional_fcs??null,life:life.get(b)?.lifecycle||null,q:life.get(b)?.quarters,method:life.get(b)?.method,notes:life.get(b)?.notes||[]}));
const c=(a,k)=>a.reduce((o,x)=>(o[x[k]]=(o[x[k]]||0)+1,o),{});
const n=rows.filter(x=>!x.live);console.log('band',band.length,'live',rows.filter(x=>x.live).length,'new',n.length,c(n,'st'),c(n,'life'));
console.log('outside band in scores',[...m.keys()].filter(k=>!band.includes(k)).join(' '));
console.log('not scored',n.filter(x=>x.st=='no'||x.st=='none').map(x=>x.b).join(' '));
console.log('life w/o four',n.filter(x=>x.life&&x.st!='four').map(x=>x.b));
const pend=n.filter(x=>x.st=='four'&&!x.life);const why={};for(const x of pend){const k=(x.notes.join('; ')||'measures differ').replace(/Execution not comparable.*/,'Execution not comparable');(why[k]??=[]).push(x.b)}
for(const[k,v]of Object.entries(why))console.log(v.length,k.slice(0,120),v.slice(0,8).join(' '));
for(const l of ['REBOUNDING','ESTABLISHED','EMERGING','RECOVERING','BUILDING','WATCH','FADING'])console.log(l,n.filter(x=>x.life==l).sort((a,b)=>b.fcs-a.fcs).map(x=>x.b+' '+x.q.map(q=>q.fcs).join('/')+(x.fcs!==x.q.at(-1).fcs?' now'+x.fcs:'')).join(', '));
fs.writeFileSync('output/fcs-band1500-final.json',JSON.stringify(rows,null,1));
