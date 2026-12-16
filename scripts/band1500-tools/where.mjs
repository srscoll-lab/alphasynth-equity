// for each sampled company print full stored rows and the pages whose text holds the most of their numbers
import fs from 'fs';const S=JSON.parse(fs.readFileSync('output/spotcheck-1215/sample25.json'));
for(const x of S){const t=fs.readFileSync(`output/spotcheck-1215/s25/${x.s}.txt`,'utf8').split('\f');console.log(`\n## ${x.s} pages ${t.length-1} chars ${t.join('').length}`);
for(const row of x.m.split('; ')){const m=row.match(/(.*) (-?[\d.]+)>(-?[\d.]+) (.*)$/);if(!m){console.log('  ?',row);continue}
const v=n=>{const a=Math.abs(+n);const fs=new Set();for(const k of [1,10])for(const d of [0,1,2]){const q=(a*k).toFixed(d);if(Math.abs(+q-a*k)<1e-6){fs.add(q);fs.add((+q).toLocaleString('en-IN',{minimumFractionDigits:d}));fs.add((+q).toLocaleString('en-US',{minimumFractionDigits:d}))}}return [...fs].filter(s=>s.length>1)};
const has=(p,n)=>v(n).some(s=>new RegExp('(^|[^\\d.,])'+s.replace(/[.]/g,'\\.')+'(?![\\d])').test(p));
const b=t.map((p,i)=>has(p,m[2])&&has(p,m[3])?i+1:0).filter(Boolean);console.log('  ',row,'=> both on pages',b.slice(0,8).join(',')||'NONE')}}
