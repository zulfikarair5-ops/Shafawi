# Jana data/mushaf.json (susunan Mushaf Madinah 1405H, fon KFGQPC QCF V1) dan kemas kini
# susun atur baris/muka surat dalam data/quran.json supaya kedudukan ayat ikut susunan yang sama.
#
# Guna: python3 scripts/build_qcf1.py <qpc-fonts> <quran-madina-html/package>
#   <qpc-fonts>: github.com/mustafa0x/qpc-fonts (mushaf.txt + mushaf-woff2/QCF_Pnnn.woff2)
#   <quran-madina-html/package>: npm quran-madina-html@2.2.2 (assets/db/v2/Madina-1405H, pecahan baris 1405H)
# Perlu: pip install fonttools brotli
# Fon QCF V1: satu aksara = satu perkataan / tanda waqaf / ۞ / nombor ayat, satu fon untuk setiap muka surat.
# Tanda waqaf dan ۞ tiada dalam kiraan perkataan data baris, jadi glyph sempit (< 500 unit) dikira tanda,
# dan bagi ayat yang ada glyph lebih (۞), pecahan baris dipilih ikut lebar baris yang paling seragam.
import json,collections,sys,statistics,itertools
from fontTools.ttLib import TTFont
QF,QMH=sys.argv[1],sys.argv[2]
Q=json.load(open('data/quran.json'));OLD=json.load(open('data/mushaf.json'))
AC=[x[2] for x in Q['s']];FA=[0]
for c in AC[:-1]:FA.append(FA[-1]+c)
rows=collections.defaultdict(list)
for l in open(f'{QF}/mushaf.txt',encoding='utf-8'):
  l=l.rstrip('\r\n')
  if l: p,g=l.split(',',1);rows[int(p)].append([ord(c) for c in g])
V=[];VW=[]
for p in range(1,605):
  f=TTFont(f'{QF}/mushaf-woff2/QCF_P{p:03d}.woff2');cm=f.getBestCmap();hm=f['hmtx']
  for r in rows[p]: V.append(r);VW.append([hm[cm[c]][0] for c in r])
assert len(V)==6236
lines=collections.defaultdict(dict);TT=collections.Counter()
for j in range(1,31):
  for e in json.load(open(f'{QMH}/assets/db/v2/Madina-1405H/juz-{j:02d}.json'))['d']:
    s,a,p,Ls=e;s+=1
    for L in Ls:
      t=L['t'];l=L['l']
      if a==0 or (a==1 and t.startswith('سُورَةُ')):
        if t: lines[p][l]=('h',s)
      elif a==1:
        if t: lines[p][l]=('b',s)
      else:
        gi=FA[s-1]+a-2;n=len(t.split());TT[gi]+=n
        lines[p].setdefault(l,[]).append((gi,n))
fonts=[];fi={}
def F(n):
  if n not in fi: fi[n]=len(fonts);fonts.append(n)
  return fi[n]
# Nama surah kekal guna glyph QCF4_QBSML (bingkai nama surah app). Basmalah = 4 glyph pertama
# fon muka surat 1 (Al-Fatihah ayat 1), gaya V1 yang sama dan fail kecil.
hdr={};bsm=('QCF_P001',[0xfb51,0xfb52,0xfb53,0xfb54])
for P in OLD['pages']:
  for r in P:
    if r[0]=='h': hdr[r[-1]]=(OLD['fonts'][r[1]],r[2] if not isinstance(r[2],list) else r[2][0])
assert len(hdr)==114
MK=500;NM=[[i for i,x in enumerate(w) if x>=MK] for w in VW]
Qas=Q['as'];Qn=len(Q['w'])
def layout(p,choice):
  pos=collections.Counter();tok=collections.Counter();res=[];amb=[]
  for l in sorted(lines[p]):
    v=lines[p][l]
    if isinstance(v,tuple): res.append((l,v));continue
    segs=[]
    for gi,n in v:
      tok[gi]+=n;k=tok[gi]
      if k>=TT[gi]: e=len(V[gi])
      else:
        x=0
        if len(NM[gi])!=TT[gi]: amb.append((l,gi));x=choice.get((l,gi),0)
        e=len(V[gi]) if k+x>=len(NM[gi]) else NM[gi][k+x]
      segs.append((gi,pos[gi],e));pos[gi]=e
    res.append((l,segs))
  return res,amb
def widths(res): return [sum(sum(VW[gi][st:e]) for gi,st,e in segs) for l,segs in res if isinstance(segs,list)]
# Nota: awalan muka surat dalam mushaf.txt untuk 83:35-36 ialah 588, tetapi kod glyphnya milik fon QCF_P589
# (sama dengan data baris), jadi muka surat setiap ayat diambil dari data baris, bukan dari mushaf.txt.
pages=[];ls=[];ps=[];hp=[0]*114
for p in range(1,605):
  res,amb=layout(p,{})
  if amb:
    best=None
    for combo in itertools.product([0,1],repeat=len(amb)):
      r2,_=layout(p,dict(zip(amb,combo)));w=widths(r2);tgt=statistics.median(w)
      # Baris tidak boleh lebih panjang dari baris penuh; baris selain terakhir sepatutnya penuh.
      sc=5*sum(max(0,x-tgt*1.005) for x in w)+sum(abs(x-tgt) for x in w[:-1])
      if best is None or sc<best[0]: best=(sc,r2)
    res=best[1]
  out=[];font=F(f'QCF_P{p:03d}')
  for l,v in res:
    if isinstance(v,tuple):
      if v[0]=='h': f,c=hdr[v[1]];out.append(['h',F(f),[c],v[1]]);hp[v[1]-1]=p
      else: out.append(['b',F(bsm[0]),bsm[1]])
      continue
    codes=[];runs=[]
    for gi,st,e in v:
      codes+=V[gi][st:e]
      if runs and runs[-1][0]==gi: runs[-1][1]+=e-st
      else: runs.append([gi,e-st])
    out.append(['l',font,codes,runs])
    gi,st,e=v[0];k=sum(1 for i in NM[gi] if i<st);qw=(Qas[gi+1] if gi+1<len(Qas) else Qn)-Qas[gi]
    ls.append(Qas[gi]+min(k,qw-1))
  assert len(out)==15 or p<=2,(p,len(out))
  pages.append(out);ps.append(Qas[[v for l,v in res if isinstance(v,list)][0][0][0]])
assert len(ls)==len(Q['ls']) and all(x<y for x,y in zip(ls,ls[1:]))
json.dump({'src':'QCF V1 (qpc-fonts) + susunan 1405H (quran-madina-html 2.2.2)','fonts':fonts,'pages':pages},open('data/mushaf.json','w'),separators=(',',':'))
Q['ls']=ls;Q['ps']=ps;Q['hp']=hp
json.dump(Q,open('data/quran.json','w'),ensure_ascii=False,separators=(',',':'))
print('ok: fonts',len(fonts),'lines',len(ls))
