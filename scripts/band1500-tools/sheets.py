import json,textwrap,os,sys
from PIL import Image,ImageDraw,ImageFont
B='output/spotcheck-1215/';L=json.load(open(B+'rest.locate.json',encoding='utf-8'));F=ImageFont.truetype('arial.ttf',15)
os.makedirs(B+'sheets',exist_ok=True)
for f in os.listdir(B+'sheets'):os.remove(B+'sheets/'+f)
tiles=[]
for g in('live','band'):
    for o in sorted((o for o in L if o['g']==g),key=lambda o:o['s']):
        for p in o['pages']:
            im=Image.open(B+'restimg/'+p['im']).convert('RGB')
            if p['h']>p['w']*0.95:
                a=max(0,int(p['y0']-230));b=min(p['h'],int(p['y1']+40))
                if b-a>900:b=a+900
                im=im.crop((0,a,p['w'],b))
            im=im.resize((780,int(im.height*.78)),Image.LANCZOS)
            cap=[]
            for i in p['rows']:
                r=o['rows'][i];cap+=textwrap.wrap(f"{r['l'][:70]}: {r['p']:g} > {r['c']:g} {r['u']} [{r['pp']} > {r['cp']}]",105)
            cap=[f"{o['s']} p{p['n']}"+(' (+%d row(s) not found)'%len(o['missing']) if o['missing'] else '')]+cap
            h=19*len(cap)+6;t=Image.new('RGB',(780,h+im.height+6),'white');d=ImageDraw.Draw(t);d.rectangle((0,0,780,h),fill='#fff3b0')
            for k,c in enumerate(cap):d.text((4,3+19*k),c,fill='black',font=F)
            t.paste(im,(0,h));tiles.append((g,o['s'],t))
sheet=0;idx=[]
for g in('live','band'):
    T=[t for t in tiles if t[0]==g];i=0
    while i<len(T):
        cols=[[],[]];hs=[0,0]
        while i<len(T):
            k=0 if hs[0]<=hs[1] else 1;h=T[i][2].height
            if hs[k]+h>1560 and hs[k]>0:
                k=1-k
                if hs[k]+h>1560 and hs[k]>0:break
            cols[k].append(T[i]);hs[k]+=h;i+=1
        sheet+=1;im=Image.new('RGB',(1568,max(hs)),'gray')
        for k in(0,1):
            y=0
            for t in cols[k]:im.paste(t[2],(k*788,y));y+=t[2].height
        im.save(B+f'sheets/{sheet:03d}.png');idx.append((sheet,g,[t[1] for c in cols for t in c]))
json.dump(idx,open(B+'sheets.json','w'));print('sheets',sheet,'live',sum(x[1]=='live' for x in idx))
