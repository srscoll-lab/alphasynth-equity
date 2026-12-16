# Corrections from the page check of the 373 earlier-quarter reads (16 Dec 2026). Values are fixed in an existing row, or the row is removed.
import json,re,shutil
O='output/life373-1216/';B='output/life373-keep/before-fix/'
FIX=[ # symbol, quarter, metric, label pattern, earlier, latest (row's canonical unit), note
('GPPL','t1','sales_volume','Bulk',557,520,'803 was the Q2 FY26 bar'),('GPPL','t2','sales_volume','Bulk',468,451,'Q4 FY25 bar'),
('INDIGOPNTS','t2','store_count','Active Dealer',18371,19352,'18,556 was another quarter'),
('PREMIERENE','t2','capacity_utilization','Cells',95,84,'75>73 was modules'),
('SATIN','t1','gnpa','GNPA',3.7,2.2,'year-ago quarter is Q1 FY26, not Q4 FY26'),('SATIN','t1','nnpa','NNPA',1.4,0.3,'year-ago quarter is Q1 FY26, not Q4 FY26'),
('ROHLTD','t2','segment_revenue','^Owned',32.8,33.0,'misread across bars'),('ROHLTD','t2','segment_revenue','^Lease',34.2,59.8,'misread across bars'),
('ROHLTD','t2','segment_revenue','^Joint',18.1,21.3,'misread across bars'),('ROHLTD','t2','segment_revenue','^Managed',11.5,9.3,'misread across bars'),
('SHILPAMED','t2','segment_revenue','Europe',48,77,'misread across bars'),('SHILPAMED','t2','segment_revenue','Domestic',7,35,'misread across bars'),
('EMIL','t2','segment_revenue','UP Country',233,278,'swapped with Delhi NCR'),('EMIL','t2','segment_revenue','Delhi NCR',113,148,'swapped with UP Country'),
('SPAL','t1','segment_revenue','Garmenting',372.94,337.33,'quarters were reversed'),
('MENONBE','t2','segment_revenue','Alkop',16.37,20.15,'swapped with Braking Systems'),('MENONBE','t2','segment_revenue','Braking',1.82,3.03,'swapped with Alkop'),
('HCG','t2','segment_revenue','South',238.8,260.7,'patient count read as revenue'),('HCG','t2','segment_revenue','West',253.6,286.5,'patient count read as revenue'),
('HCG','t2','segment_revenue','East',64.6,69.9,'patient count read as revenue'),('HCG','t2','segment_revenue','International',14.1,19.6,'swapped with Milann'),('HCG','t2','segment_revenue','Milann',14.1,15.7,'swapped with Kenya'),
('CARYSIL','t2','sales_volume','Steel Sink',46,45,'44>48 was the EBITDA chart'),
('STAR','t2','segment_revenue','^Ex-US',480,645.8,'quarters were reversed'),('STAR','t2','segment_revenue','^US',651.5,646.7,'quarters were reversed'),('STAR','t2','segment_revenue','^Access',58.9,31,'quarters were reversed'),
('INDIANB','t2','loan_assets','Domestic',588140,667113,'total advances, as in June (was domestic only)'),
('MASFIN','t2','loan_assets','Assets Under',12099.8,14363.7,'both figures standalone (latest was consolidated, earlier standalone)'),
('MPSLTD','t2','segment_revenue','Research',111.16,119.55,'total including AJE, as in June (was excluding AJE)'),
('MEDPLUS','t1','segment_revenue','Diagnostic',30.29,37.076,'earlier figure was Q4 FY26; Q1 FY26 from the NSE results filing'),('MEDPLUS','t1','segment_revenue','Others',0.225,0.132,'earlier figure was Q4 FY26; Q1 FY26 from the NSE results filing'),
('MEDPLUS','t2','segment_revenue','Diagnostic',28.083,34.78,'earlier figure from the NSE results filing'),('MEDPLUS','t2','segment_revenue','Others',0.369,0.629,'both figures from the NSE results filing'),
('SASKEN','t2','segment_revenue','Software',148.011,209.4767,'earlier figure was Q3 FY26; Q4 FY25 from the NSE results filing'),
]
DROP=[('CAMS','t2','market_share','.','share of fund assets; June and September are share of live SIPs'),
('ZYDUSWELL','t2','market_share','Sugar Free','a different product from June and September'),
('MAPMYINDIA','t2','segment_revenue','.','company changed its segments after March'),
('GALLANTT','t1','sales_volume','.','sponge iron; September is pellets (none sold in June)'),
('CAMLINFINE','t2','segment_revenue','Performance','not the same grouping as June and September'),
('VSTIND','t2','segment_revenue','Cigarette','before excise duty; June and September are after'),
('BLSE','t2','disbursements','.','loan leads, not loans disbursed'),
('MAXHEALTH','t1','capacity_utilization','.','June 2025 occupancy is not printed'),
('TORNTPHARM','t1','segment_revenue','India Rx','acquired JB business only; March is all of India'),]
path=lambda b,s,t:f'{b}{t}/raw/{s}-2026-12-16T000000000Z.json'
log=[]
for s,t in {(x[0],x[1]) for x in FIX+DROP}: shutil.copy(path(B,s,t),path(O,s,t))
def load(s,t): return json.load(open(path(O,s,t),encoding='utf8'))
def save(s,t,d): json.dump(d,open(path(O,s,t),'w',encoding='utf8'),ensure_ascii=False)
lab=lambda c:(c['current_source_locator'].get('quoted_label') or c['source_metric_label'])
for s,t,m,p,a,b,n in FIX:
    d=load(s,t);h=[c for c in d['payload']['candidates'] if c['canonical_metric_id']==m and re.search(p,lab(c))]
    assert len(h)==1,(s,t,m,p,[lab(c) for c in d['payload']['candidates']])
    c=h[0];log.append(dict(s=s,t=t,m=m,label=lab(c),old=[c['previous_canonical_value'],c['current_canonical_value']],new=[a,b],note=n))
    c['correction_note']=f"Corrected from {c['previous_canonical_value']} > {c['current_canonical_value']} on the page check, 16 Dec 2026: {n}"
    for k,v in(('previous',a),('current',b)):
        r=(c[k+'_raw_value']/c[k+'_canonical_value']);c[k+'_canonical_value']=v;c[k+'_raw_value']=round(v*r,6)
    if s=='SATIN': c['previous_period']={**c['previous_period'],'label':'Q1 FY26','end_date':'2025-06-30'}
    if s=='INDIANB':
        for k in('previous','current'): c[k+'_source_locator']['quoted_label']='Advances (total)'
    if s=='MASFIN': c['previous_consolidation_basis']=c['current_consolidation_basis']='standalone'
    save(s,t,d)
for s,t,m,p,n in DROP:
    d=load(s,t);C=d['payload']['candidates'];h=[c for c in C if c['canonical_metric_id']==m and re.search(p,lab(c))];assert h,(s,t,m,p)
    for c in h: log.append(dict(s=s,t=t,m=m,label=lab(c),old=[c['previous_canonical_value'],c['current_canonical_value']],new=None,note=n))
    d['payload']['candidates']=[c for c in C if c not in h];save(s,t,d)
json.dump(log,open('output/life373-keep/fixlog.json','w',encoding='utf8'),ensure_ascii=False,indent=1)
print(len(FIX),'fixed',len(log)-len(FIX),'rows removed',len({x['s'] for x in log}),'companies')
