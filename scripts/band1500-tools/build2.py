import json,collections,statistics as st,sys
from openpyxl import Workbook
from openpyxl.styles import Font,PatternFill,Alignment
from openpyxl.utils import get_column_letter
J=lambda f:json.load(open(f,encoding='utf-8'))
C=collections.Counter
# what is really live (fcsband1203); the local batch holds the corrections that are not deployed
live=J('output/fcs-research-batch-20261130.bak-livefix1215.json')['companies']
FIXED={x['symbol']:x for x in J('public/data/fcs-research-batch-20261130.json')['companies']}
L={x['symbol']:x for x in live}
gaps=J('output/gap-analysis-20261130-eod/gaps.json'); U={g['symbol']:g for g in gaps}
def lst(f):
    d=J(f); d=d if isinstance(d,list) else d['companies']; return {x['symbol']:(x.get('company_name') or x.get('companyName') or x['symbol']) for x in d}
A=lst('data/pilot-1000/next250-20261203.json'); B=lst('data/pilot-1000/band1001-1500-20261214.json')
S={x['symbol']:x for x in J('output/fcs-xbrl-band1500/q0/scores.json')}
for x in J('output/fcs-web-band1500-q0/scores.json'):
    if x['symbol'] not in S: S[x['symbol']]=x
BL={x['b']:x for x in J('output/fcs-band1500-final.json')}
BF=set(open('output/band1500-fin.txt').read().split())
W='Live score used another company\'s filing. Corrected score (not yet live): '
NOTE={k:W+v for k,v in {'BEL':'59 provisional','BSE':'86','POWERINDIA':'67','APOLLO':'87 provisional','ETHOSLTD':'60 provisional','HCC':'30 provisional','KNRCON':'43','CELLO':'45','ORIENTCEM':'28 provisional'}.items()}
NOTE['NEPHROPLUS']='Live score uses company-adjusted margins. Corrected score with statutory margins: 74'
NOTE['RAYMONDREL']='Execution figure was wrong (PDF check). Corrected score (not yet live): 70 provisional'
NOTE['GALLANTT']='Execution figure was India-wide, not the company. Corrected score (not yet live): 42 provisional'
NOTE['AEQUS']='Live margins are wrong (a loss margin read as positive). Corrected score is unchanged at 44'
import csv
for r in csv.DictReader(open('C:/Users/admin/Documents/Trading-Strategy/reports/PDF_check_record_Q2FY27.csv',encoding='utf-8-sig')):
    if r['result'] not in('corrected','removed') or r['company'] in NOTE: continue
    k=r['company']
    if r['list']=='live':
        a,b=L[k],FIXED[k];t=lambda x:str(x['fcsScore'])+(' provisional' if x.get('provisional') else '')
        NOTE[k]='Execution figure(s) corrected after PDF check. '+('Score unchanged' if t(a)==t(b) else 'Corrected score (not yet live): '+t(b))
    elif k not in L: NOTE[k]='Execution figure(s) corrected after PDF check; score here is the corrected one'
# 16 Dec: Execution newly read and page-checked for provisional companies
for x in J('output/fcs-wide376-1216/result.json')['out']:
    if x.get('type')!='4': continue
    k=x['s']
    if x['live']: NOTE[k]=f"Execution newly read and page-checked; full four-factor score (not yet live): {FIXED[k]['fcsScore']}"+(f", {FIXED[k]['lifecycle'].title()}" if FIXED[k].get('lifecycle') else '')
    else: NOTE[k]='Execution newly read and page-checked (16 Dec)'
print('U',len(U),'A',len(A),'B',len(B),'overlaps',len(set(U)&set(A)),len(set(U)&set(B)),len(set(B)&set(L)),len(set(A)&set(B)))
others=[s for s in L if s not in U and s not in A]
print('others',others)
F=['earnings','economics','execution','balance_sheet']
rows=[]
for s in list(dict.fromkeys(list(U)+list(A)+others+list(B))):
    g='Original 750' if s in U else 'Ranks 751-1,000' if s in A else 'Ranks 1,001-1,500' if s in B else 'Other'
    name=(L[s]['companyName'] if s in L else (U[s]['company_name'] if s in U else A.get(s) or B.get(s)))
    q=[None]*4;life='';per='';note=''
    if s in L:
        x=L[s];typ='Provisional (3 factors)' if x.get('provisional') else 'Four-factor';sc=x['fcsScore'];life=x.get('lifecycle') or ''
        per=x['fcsPeriod'];cp={c['period']:c['fcs'] for c in x['checkpoints']}
        q=[cp.get(p) for p in('Q3 FY26','Q4 FY26','Q1 FY27','Q2 FY27')] if life else [None]*4
        stt='In live app'; fin='Yes' if x.get('lane') else ''
        have={f['factor'] for f in x['factors']}; 
    elif s in B:
        x=S.get(s);stt='Scored, not yet in live app';fin='Yes' if s in BF else '';have=set(x['factors']) if x else set()
        if x and x['fcs'] is not None: typ,sc='Four-factor',x['fcs']
        elif x and x.get('provisional_fcs') is not None: typ,sc='Provisional (3 factors)',x['provisional_fcs']
        else: typ,sc='Not scored',None
        per='Q2 FY27' if sc is not None else ''
        if BL[s]['life']:
            life=BL[s]['life'];d={z['period_end']:z['fcs'] for z in BL[s]['q']};q=[d.get(k) for k in('2025-12-31','2026-03-31','2026-06-30','2026-09-30')]
        if sc is None: stt='Not scored'
    else: typ,sc,stt,fin,have='Not scored',None,'Not in live app','',None
    miss='' if have is None else ', '.join(f.replace('_',' ') for f in F if f not in have)
    rows.append([s,name,g,U.get(s,{}).get('segment',''),fin,typ,sc,per,life.title(),*q,miss,stt,NOTE.get(s,'')])
print(C((r[2],r[5]) for r in rows)); print('seg',C((r[3],r[5]) for r in rows if r[2]=='Original 750'))
lr=[r for r in rows if r[14]=='In live app']
bk=lambda v:'80+' if v>=80 else '60-79' if v>=60 else '40-59' if v>=40 else '<40'
for nm,rr in(('live',lr),('live4',[r for r in lr if r[5]=='Four-factor']),('liveP',[r for r in lr if r[5][0]=='P']),('band',[r for r in rows if r[2].startswith('Ranks 1,') and r[6] is not None])):
    print(nm,len(rr),C(bk(r[6]) for r in rr),'median',st.median(r[6] for r in rr))
print('miss prov',C(r[13] for r in lr if r[5][0]=='P'))
for k in C(r[8] for r in lr):
    rr=[r for r in lr if r[8]==k];print(k or 'none',len(rr),C(r[2] for r in rr),'med',st.median(r[6] for r in rr))
    if k: print('   ',[(r[0],r[10],r[11],r[12]) for r in sorted(rr,key=lambda r:-r[6])[:5]])
print('fin',C((r[5],bool(r[8])) for r in lr if r[4]))
print('not Q2',[(r[0],r[7]) for r in lr if r[7]!='Q2 FY27'])
print('unscored750',[r[0] for r in rows if r[2]=='Original 750' and r[6] is None])
print('cp mismatch',[(r[0],r[6],r[12]) for r in lr if r[8] and r[6]!=(r[12] or r[11])])
new=[r for r in rows if r[2].startswith('Ranks 1,') and r[14]!='In live app']
print('NEWBAND',len(new),C(r[5] for r in new),C(bk(r[6]) for r in new if r[6] is not None),'med',st.median(r[6] for r in new if r[6] is not None))
print('dups',[(s,L[s]['fcsScore'],L[s].get('provisional'),S.get(s,{}).get('fcs'),S.get(s,{}).get('provisional_fcs')) for s in B if s in L])
print('prov with 4',[(r[0],r[6],sorted({(f['factor'],f['source']) for f in L[r[0]]['factors'] if f['factor']=='execution'})) for r in lr if r[5][0]=='P' and not r[13]])
print('q1 life',[(r[0],r[8],L[r[0]]['checkpoints']) for r in lr if r[7]!='Q2 FY27'])
print('totals',C(r[5] for r in rows),len(rows))
for r in rows:
    if r[5][0]=='P' and not r[13]: r[13]='execution printed, not counted in score'
wb=Workbook();ws=wb.active;ws.title='All companies'
H=['Symbol','Company','Group','Size (original 750)','Financials lane','Score type','FCS (0-100)','Quarter scored','Lifecycle','FCS Q3 FY26','FCS Q4 FY26','FCS Q1 FY27','FCS Q2 FY27','Missing factor(s)','Status','Note']
ws.append(H)
for r in sorted(rows,key=lambda r:(-(r[6] if r[6] is not None else -1),r[0])):ws.append(r)
for c in ws[1]:c.font=Font(bold=True,color='FFFFFF');c.fill=PatternFill('solid',fgColor='1F3A5F');c.alignment=Alignment(wrap_text=True,vertical='center')
for i,w in enumerate([14,38,19,14,12,23,10,11,14,10,10,10,10,38,26,60],1):ws.column_dimensions[get_column_letter(i)].width=w
ws.freeze_panes='C2';ws.auto_filter.ref=ws.dimensions
wb.save(sys.argv[1]);print('rows',len(rows))
