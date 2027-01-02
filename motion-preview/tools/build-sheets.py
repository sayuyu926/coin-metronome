"""Makes assets/garment and assets/pets from the two hand-off folders.

  python3 tools/build-sheets.py <garment-motion-v1> <companion-motion-v1>

The companion sheets are only converted (lossless). The garment sheets get three corrections, always the same way in every
layer, so that back + body + front is still exactly the finished picture:
  1. walk and brisk, all six characters: the body was lowest half-way between two beats; now it is lowest on frames 2 and 18
  2. star apprentice (05): cloth colours back to the original pink, cream and blue
  3. traveller (02): stray red pixels at the edge of hands and bag
Needs Pillow and numpy."""
import math, os, sys
import numpy as np
from PIL import Image
SRC,PETS=sys.argv[1]+'/atlas',sys.argv[2]+'/sheets';HERE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAITS=('walk','brisk','run','sprint');INK=(14,6,14)

def ramp(x,pts): return np.stack([np.interp(x,[p[0] for p in pts],[p[1][i] for p in pts]) for i in range(3)],-1).round().astype(np.uint8)
def recolour(a,back):
  p=a.copy();R,G,B=[a[...,i].astype(int) for i in range(3)];on=a[...,3]>0;v=np.maximum(np.maximum(R,G),B)
  dark=on&(v<37);blue=on&~dark&(B>R)&(B-G>=10)&(R<100)&(B-R>=6)&~(R>G+14);warm=on&~dark&(R>G)&(G>=B);pink=on&~dark&~blue&~warm
  p[dark,:3]=INK
  p[blue,:3]=ramp(B,[(37,(24,34,68)),(40,(29,41,82)),(50,(38,53,98)),(73,(47,65,116)),(89,(56,78,138)),(142,(84,112,180))])[blue]
  p[warm,:3]=ramp(R,[(80,(178,112,120)),(162,(236,196,150)),(193,(250,222,165)),(249,(255,242,196))])[warm]
  p[pink,:3]=(ramp(R,[(37,(66,26,60)),(73,(122,54,111)),(125,(154,71,138)),(150,(172,82,154))]) if back else ramp(R,[(37,(70,28,62)),(56,(120,54,108)),(74,(160,76,143)),(101,(182,88,164)),(160,(211,104,188)),(190,(226,132,206)),(226,(254,165,231))]))[pink]
  return p
def grow(m):
  q=np.pad(m,1);h,w=q.shape
  return np.any([q[1+y:h-1+y,1+x:w-1+x] for y in(-1,0,1) for x in(-1,0,1)],0)
def groups(m):
  seen=np.zeros_like(m)
  for y,x in zip(*np.where(m)):
    if seen[y,x]:continue
    todo=[(y,x)];seen[y,x]=1;c=[]
    while todo:
      b,a=todo.pop();c.append((b,a))
      for u in range(max(0,b-1),min(160,b+2)):
        for v in range(max(0,a-1),min(160,a+2)):
          if m[u,v] and not seen[u,v]:seen[u,v]=1;todo.append((u,v))
    yield c
dots=0
def undot(c):
  global dots
  R,G,B=[c[...,i].astype(int) for i in range(3)];on=c[...,3]>0
  m=on&(R>70)&(R-G>50)&(B-G>6)&(R-B>28)&(G<62);edge=grow(~on);m[:78]=False
  for k in groups(m):
    if len(k)<=5 and any(edge[y,x] for y,x in k):
      for y,x in k:c[y,x,:3]=(20,8,12);dots+=1
  return c
def bob(d,gait,who):
  """Moves everything above the legs by whole pixels; the feet stay where they are."""
  tops=[int(np.where(d['full'][k][...,3].any(1))[0][0]) for k in range(32)];mean=np.mean(tops);amp=1.2 if gait=='walk' else 1.6
  for k in range(32):
    dy=int(round(mean+amp*math.cos(2*math.pi*(k-2)/16)))-tops[k]
    cut=int(max(np.where((d['front'][k]|d['back'][k])[...,3].any(1))[0]))+1 if who in('02','05') else 128
    rows=np.arange(160);src=np.clip(np.where(rows<cut+dy,rows-dy,np.maximum(rows,cut)),0,159)
    for l in d:
      n=d[l][k][src]
      if dy>0:n[:dy]=0
      d[l][k]=n
def cut(a): return [a[k//16*160:k//16*160+160,k%16*160:k%16*160+160].copy() for k in range(32)]
def joined(c): return Image.fromarray(np.vstack([np.hstack(c[:16]),np.hstack(c[16:])]))
def save(im,path):
  im.save(path,lossless=True,method=6,exact=True);assert (np.array(Image.open(path).convert('RGBA'))==np.array(im)).all(),path

for who in('01','02','03','04','05','06'):
  for g in GAITS:
    d={l:np.array(Image.open(f'{SRC}/{who}/{g}/{l}.png').convert('RGBA')) for l in('back','body','front','fabric','full')}
    if who=='05':
      for l in('back','front','fabric'):d[l]=recolour(d[l],l=='back')
    d={l:cut(a) for l,a in d.items()}
    if who=='02':d['body']=[undot(x) for x in d['body']]
    if g in('walk','brisk'):bob(d,g,who)
    if who=='05':
      for k in range(32):
        on=(d['back'][k][...,3]|d['body'][k][...,3]|d['front'][k][...,3])>0;e=on&grow(~on)
        for l in('back','front'):d[l][k][e&(d[l][k][...,3]>0),:3]=INK
        f=d['fabric'][k][...,3]>0;d['fabric'][k][f&grow(~f),:3]=INK
    im=Image.new('RGBA',(2560,320));sh={l:joined(c) for l,c in d.items()}
    for l in('back','body','front'):im=Image.alpha_composite(im,sh[l])
    if who not in('02','05'):assert (np.array(im)==np.array(sh['full'])).all(),(who,g)
    sh['full']=im;full=cut(np.array(im));top=[int(np.where(c[...,3].any(1))[0][0]) for c in full];low=[int(np.where(c[...,3].any(1))[0][-1]) for c in full]
    low_body=sorted(range(32),key=lambda k:-top[k]);print(who,g,'lowest body',sorted(k for k in range(32) if top[k]==max(top)),'ground',max(low))
    for l,i in sh.items():save(i,f'{HERE}/assets/garment/{who}-{g}-{l}.webp')
print('red pixels',dots)
for who in('cat','dog'):
  for g in GAITS+('sit','sleep'):
    im=Image.new('RGBA',(2048,192))
    for l in('tail','hind','fore','body','head','ears','full'):
      i=Image.open(f'{PETS}/{who}/{g}/{l}.png').convert('RGBA');save(i,f'{HERE}/assets/pets/{who}-{g}-{l}.webp')
      if l!='full':im=Image.alpha_composite(im,i)
      else:assert (np.array(im)==np.array(i)).all(),(who,g)
print('pets ok')
