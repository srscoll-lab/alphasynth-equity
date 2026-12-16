# Adds the 16 Dec page-checked figures to the PDF check record (idempotent: starts from the 15 Dec copy).
import csv,json,os,shutil,collections
R='C:/Users/admin/Documents/Trading-Strategy/reports/PDF_check_record_Q2FY27.csv';B='output/PDF_check_record_Q2FY27.before-wide376.csv'
if not os.path.exists(B): shutil.copy(R,B)
old=list(csv.reader(open(B,encoding='utf-8-sig')));loc={}
for r in json.load(open('output/spotcheck-1215/wide376.located.json',encoding='utf8')): loc[(r['s'],r['m'],r['q'],r['a'])]=r['loc'][0]
n=collections.Counter()
for r in json.load(open('output/fcs-wide376-1216/result.json',encoding='utf8'))['record']:
    l=loc.get((r['s'],r['m'],r['q'],r['a']));n[r['result']]+=1;rm=r['result']=='removed'
    pg=l[2] if l and l[1] else ''
    if r['s']=='GANESHCP': pg=36
    if r['s']=='RALLIS' and 'Crop' in r['q']: pg=19
    old.append([r['list'],r['s'],os.path.basename(l[1]) if l and l[1] else '',r.get('url') or '',pg,r['m'],r['q'],r['u'],r['a'],r['b'],r['result'],'' if rm else r['na'],'' if rm else r['nb'],'' if rm else r['q'],('wider Execution reading, 16 Dec. '+r['why']).strip()])
csv.writer(open(R,'w',encoding='utf-8-sig',newline='')).writerows(old);print(n,'rows',len(old)-1)
