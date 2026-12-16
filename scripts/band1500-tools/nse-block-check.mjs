// Prints any NSE refusal (401/403/429) found in a run's raw files; exit 3 if there is one.
import fs from 'node:fs';let hit=0;
for(const dir of process.argv.slice(2))for(const f of fs.existsSync(dir+'/raw')?fs.readdirSync(dir+'/raw'):[]){let p;try{p=JSON.parse(fs.readFileSync(`${dir}/raw/${f}`)).payload}catch{continue}
 for(const d of p?.diagnostics||[])if(d.outcome==='http_error'&&/^(401|403|429)$/.test(String(d.detail))&&/nseindia/i.test(String(d.sourceUrl))){console.log('NSE BLOCK',f,d.detail,d.sourceUrl);hit=1}}
process.exit(hit?3:0);
