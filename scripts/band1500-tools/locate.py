# finds stored Execution values on PDF pages (pdftotext -bbox); writes rest.locate.json: per doc, rows, chosen pages, boxes
import json,os,re,subprocess,sys,html
B='output/spotcheck-1215/';docs=json.load(open(B+'remaining-exec-docs.json',encoding='utf-8'))
live={c['symbol']:c for c in json.load(open('public/data/fcs-research-batch-20261130.json',encoding='utf-8'))['companies']}
band={}
R='output/fcs-web-band1500-q0/raw/'
def rows(x):
    if x['g']=='live':
        return [dict(m=f['metric'],l=f['printed'],p=f['previous'],c=f['current'],u=f['unit'],pp=f['previousPeriod'],cp=f['currentPeriod']) for f in live[x['s']]['factors'] if f['factor']=='execution' and f['url']==x['u']]
    for y in sorted((f for f in os.listdir(R) if f.startswith(x['s']+'-20')),reverse=True):
        p=json.load(open(R+y,encoding='utf-8'))['payload'] or {}
        e=[c for c in p.get('candidates',[]) if c['factor_id']=='execution']
        if not e: continue
        ids={d['document_id'] for d in p['documents'] if d['source_url']==x['u']}
        return [dict(m=c['canonical_metric_id'],l=(c.get('current_source_locator') or {}).get('quoted_label',''),p=c['previous_canonical_value'],c=c['current_canonical_value'],u=c['canonical_unit'],pp=c['previous_period']['label'],cp=c['current_period']['label']) for c in e if c['current_document_id'] in ids]
    return []
def forms(v):
    v=abs(float(v));o=set()
    for k in(1,10,100,.1,.01,1000,.001):
        x=v*k
        for d in(0,1,2):
            if abs(round(x,d)-x)<=1e-6*max(1,x) and round(x,d)!=0:o.add(round(x,d))
    return o
num=re.compile(r'\(?-?[\d,]+(?:\.\d+)?\)?%?$')
def parse(w):
    w=w.replace('₹','').replace('Rs.','').replace('`','').strip('*~+#^:;').rstrip('.')
    w=re.sub(r'(Cr|cr|Mn|mn|MT|x|bps|K)\.?$','',w)
    if not num.match(w):return None
    try:return abs(float(w.strip('()%').strip('%').replace(',','').replace('(','').replace(')','')))
    except:return None
out=[]
for x in docs:
    f=B+'rest/'+x['file']
    if not os.path.exists(f):continue
    t=subprocess.run(['pdftotext','-bbox',f,'-'],capture_output=True).stdout.decode('utf-8','ignore')
    pages=[]
    for pg in re.findall(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>',t,re.S):
        ws=[(float(a),float(b),float(c),float(d),html.unescape(w)) for a,b,c,d,w in re.findall(r'<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">(.*?)</word>',pg[2])]
        pages.append((float(pg[0]),float(pg[1]),ws,[parse(w[4]) for w in ws],' '.join(w[4] for w in ws).lower()))
    rs=rows(x);sc={}
    for i,r in enumerate(rs):
        fp,fc=forms(r['p']),forms(r['c']);toks=[k for k in re.findall(r'[a-z]{4,}',r['l'].lower())]
        for n,(W,H,ws,ns,tx) in enumerate(pages):
            bp=[ws[j][:4] for j,v in enumerate(ns) if v in fp];bc=[ws[j][:4] for j,v in enumerate(ns) if v in fc]
            if bp and bc:
                s=2+2*(sum(k in tx for k in toks)/len(toks) if toks else 0)-min(1,(len(bp)+len(bc))/60)
                sc.setdefault(n,{})[i]=(s,bp,bc)
    chosen=[];left=set(range(len(rs)))
    while left:
        best=max(sc,key=lambda n:sum(sc[n][i][0] for i in sc[n] if i in left),default=None)
        if best is None or not any(i in left for i in sc[best]):break
        chosen.append(dict(page=best+1,W=pages[best][0],H=pages[best][1],rows=[i for i in sc[best] if i in left],bp=[b for i in sc[best] if i in left for b in sc[best][i][1]][:40],bc=[b for i in sc[best] if i in left for b in sc[best][i][2]][:40]))
        left-=set(sc[best])
    out.append(dict(g=x['g'],s=x['s'],file=x['file'],n=len(pages),rows=rs,pages=chosen,missing=sorted(left)))
json.dump(out,open(B+'rest.locate.json','w',encoding='utf-8'),indent=0)
print(len(out),'docs',sum(len(o['rows']) for o in out),'rows; pages',sum(len(o['pages']) for o in out),'; docs with a row not found',sum(bool(o['missing']) for o in out),'; rows not found',sum(len(o['missing']) for o in out))
