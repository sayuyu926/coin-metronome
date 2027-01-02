"""Plays the preview in Chromium. python3 tests/browser.py [folder for screenshots]   (needs: pip install playwright pillow)"""
import asyncio,http.server,os,sys,threading
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));SHOTS=sys.argv[1] if len(sys.argv)>1 else None
class Quiet(http.server.SimpleHTTPRequestHandler):
  def __init__(s,*a):super().__init__(*a,directory=ROOT)
  def log_message(s,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Quiet);threading.Thread(target=server.serve_forever,daemon=True).start();URL=f'http://127.0.0.1:{server.server_port}/'
bad=[]
def check(name,ok,more=''):
  print('PASS' if ok else 'FAIL',name,more);ok or bad.append(name)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required']);c=await b.new_context(viewport={'width':1100,'height':900});g=await c.new_page();errors=[]
    g.on('pageerror',lambda e:errors.append(str(e)));g.on('console',lambda m:m.type=='error' and errors.append(m.text))
    await g.goto(URL);await g.wait_for_load_state('networkidle')
    async def put(i,v):await g.evaluate('([i,v])=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event("input"));e.dispatchEvent(new Event("change"))}',[i,v])
    press=lambda box,v:g.click(f'#{box} button[data-v="{v}"]')
    shot=lambda n,**k:g.screenshot(path=f'{SHOTS}/{n}.png',**k) if SHOTS else asyncio.sleep(0)
    # every beat: the first picture drawn after it must be frame 2 or 18, for both figures, also on a slow screen
    record='''([n,fps])=>new Promise(r=>{const o=[];let b=trial.drawn().beat,late=0;const f=()=>{const d=trial.drawn();if(d.beat!==b){if(d.beat>b+1)late++;b=d.beat;o.push([d.k,d.pk,d.beat%2])}o.length<n?requestAnimationFrame(f):r({o,late})};requestAnimationFrame(f)})'''
    for fps in(60,30):
      if fps==30:await g.evaluate('''()=>{const raf=window.requestAnimationFrame.bind(window);let odd=0;const q=[];const tick=t=>{odd^=1;if(odd){const l=q.splice(0);for(const f of l)f(t)}raf(tick)};raf(tick);window.requestAnimationFrame=f=>q.push(f)}''')
      for bpm in(20,70,120,190,300):
        await put('bpm',bpm);n=2 if bpm==20 else 12;z=await g.evaluate(record,[n,fps]);check(f'feet on the beat, {bpm} BPM, {fps} FPS',all(k==pk==2+16*odd for k,pk,odd in z['o']) and not z['late'],f"{len(z['o'])} beats")
    await g.reload();await g.wait_for_load_state('networkidle')
    await g.evaluate("window.J=[];{let l=trial.state().pos;const f=()=>{const s=trial.state();J.push(s.pos-l);l=s.pos;requestAnimationFrame(f)};f()}");seq=[]
    for v in(69,70,124,125,189,190,196,64):await put('bpm',v);await g.wait_for_timeout(200);seq.append((await g.evaluate('trial.state().gait')))
    check('gait limits',seq==['walk','brisk','brisk','run','run','sprint','sprint','walk'],seq);check('no jump back when the tempo changes',await g.evaluate('J.every(x=>x>=-1e-6&&x<.2)'))
    await g.click('#sound');await put('bpm',146)
    for m,grid in(('44',1),('44s',2),('44r',1),('68',1)):
      await put('meter',m);await g.wait_for_timeout(500);h=await g.evaluate('new Promise(r=>{const s=new Set();let n=0;const i=setInterval(()=>{for(const t of trial.hits())s.add(trial.posAt(t));if(++n>40){clearInterval(i);r([...s])}},50)})');check(f'clicks on the grid, {m}',len(h)>3 and all(abs(x*grid-round(x*grid))<.002 for x in h),f'{len(h)} clicks')
    z=await g.evaluate(record,[8,60]);check('feet on the beat in 6/8 with sound',all(k==2+16*o for k,_,o in z['o']));await g.click('#sound');await put('meter','44')
    for _ in range(3):await g.click('#play');await g.wait_for_timeout(150)
    k=await g.evaluate('trial.state().k');
    for _ in range(32):await g.click('#next')
    check('32 steps come round',await g.evaluate('trial.state().k')==k)
    # layers drawn by the page = finished picture, every frame of every sheet
    same='''([a,b])=>{const d=i=>document.getElementById(i).getContext('2d').getImageData(0,0,document.getElementById(i).width,document.getElementById(i).height).data,x=d(a),y=d(b);let n=0,s=0;for(let i=0;i<x.length;i++){if(x[i]!==y[i])n++;s+=x[i]}return [n,s]}'''
    two='()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))';wrong=[];count=0
    async def frames(pairs,name):
      nonlocal count
      for k in range(32):
        await put('frame',k);await g.evaluate(two)
        for q in pairs:
          n,s=await g.evaluate(same,q);count+=1
          if n or s<1e5:wrong.append((name,k,q,n))
    for who in range(1,7):
      await press('who',who);await press('pet','cat' if who%2 else 'dog');await g.wait_for_load_state('networkidle')
      for v in(64,104,146,196):await press('gait',v);await frames([['v0','v1'],['p0','p1']],(who,v))
    for pet in('cat','dog'):
      await press('pet',pet);await press('gait','rest')
      for i in('sit','sleep'):await put('idle',i);await frames([['p0','p1']],(pet,i))
    check('layers equal the finished picture in the page',not wrong,f'{count} pictures {wrong[:3]}')
    await press('pet','dog');await put('idle','sit');await g.click('#play');await g.wait_for_timeout(300);await shot('rest');a=await g.evaluate('trial.drawn().pk');await g.wait_for_timeout(700);check('resting companion moves',a!=await g.evaluate('trial.drawn().pk'))
    await press('gait',196);await press('who',6);await put('place','forest');await g.wait_for_timeout(900);await g.click('#play');await put('frame',2);await g.wait_for_timeout(200);await shot('sprint',full_page=True)
    await press('hop',1);await put('place','town');await put('hour','21.5');await put('items','note');await press('ground','grid');await press('pet','cat');await g.wait_for_timeout(500);await shot('hop',full_page=True)
    await g.fill('#memo','測試');await g.click('#add');check('note names both figures','浣熊＋虎斑貓｜衝刺｜第 2 格｜測試' in await g.inner_text('#list'));await g.click('#old');await g.wait_for_timeout(200);await shot('old')
    for w in(360,390,700):
      m=await(await b.new_context(viewport={'width':w,'height':800},device_scale_factor=2)).new_page();m.on('pageerror',lambda e:errors.append(str(e)));await m.goto(URL);await m.wait_for_load_state('networkidle');check(f'no sideways scroll at {w}',await m.evaluate('document.documentElement.scrollWidth')<=w)
      if SHOTS and w==390:await m.screenshot(path=f'{SHOTS}/phone.png',full_page=True)
    check('no page errors',not errors,errors[:3]);await b.close()
asyncio.run(main());print('FAILED' if bad else 'ALL PASSED',bad or '');sys.exit(bool(bad))
