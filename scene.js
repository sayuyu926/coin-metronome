/* 像素場景：人物和寵物跟著節拍走、跳、跑，並吃到每一拍的金幣。所有圖案都是用文字點陣畫出來的。 */
const Scene = (() => {
  const P = { h:'#7a3b2e',H:'#a8583c',s:'#f6c9a0',S:'#dd9f78',e:'#2a2140',w:'#ffffff',r:'#ef8f80',
    c:'#e2574c',C:'#b53a40',y:'#ffd34d',Y:'#e09a2b',j:'#3e4f8f',J:'#2c3868',b:'#5a3a35',
    n:'#5b3a29',N:'#83573a',g:'#2f9d8f',G:'#1f7472',t:'#c08a4e',T:'#8f6237',
    a:'#a39382',d:'#574a43',l:'#e8dccb',p:'#e58a8a',o:'#c5d94a',k:'#2f2d3d',K:'#55536b',W:'#fff8ee',v:'#d8cfd0',m:'#ff8896' };
  const HEAD = { girl: [
    '....hhhhhhh...',
    '..hhhHHHhhhh..',
    '.hhHHHHhhhhhh.',
    '.hhHHhhhhhhhh.',
    'hhhhhhhhhhhhhh',
    'hhhhhhshhhsshh',
    'hhhhsssssssssh',
    'hhhhsswesswes.',
    'hhSsssessssess',
    'hhSssssssssss.',
    '.hhsrrssssrrs.',
    '..hhSssssmss..',
    '....SSssss....'], boy: [
    '...n..nnn.n...',
    '..nnnNNNnnnn..',
    '.nnNNNNNNnnnn.',
    'nnnNNNnnnnnnn.',
    '.nnnnnnnnnnnnn',
    '.nnnnsnnnssnn.',
    '.nnnsssssssss.',
    '.nnsssswessws.',
    '.nSssssesssess',
    '..Ssssssssssss',
    '..ssrrssssrrs.',
    '...sSssssmss..',
    '....SSssss....'] };
  const BODY = { girl: ['.yyyyyyyy.','.YyyyyyyY.','.CccccccCC','CCccccyccC','CcccccyccC','CccccccccC','CCcccccccc','.jjjjjjjj.'],
    boy: ['..ssSSss..','.wwwwwwww.','.GggggggGG','GGgggwgggG','GggggwwggG','GgggggwggG','GGgggggggg','.ttttttTT.'] };
  const CATH = ['.a.......a..','.ap.....pa..','.aad.d.daaa.','aaadadadaaaa','adaaaaaaaaaa','aaaoeaaaoeaa','ddaoeallloea','aaallllppll.','.dallllelll.','...llllll...'];
  const CATZ = CATH.map((r,i)=>i==5?'aaaaaaaaaaaa':i==6?'ddaeealllee.':r);
  const CATB = ['..aaddaaddaaddaaa.','.aaaddaaddaaddaaaa','aaaaddaaddaaddaaaa','aaaaadaaadaaadaaaa','aaaaaaaaaaaaaaalll','.aallllllllllllll.'];
  const CATS = ['......aaaaaa..','.....aaaaaaaa.','....aaddaalll.','...aaddaaalll.','..aaddaadalll.','..addaaddalll.','.aaddaadaalla.','.aadaaadaaaaa.','.aaaaaaaaa.aa.','.aaaadaaaa.aa.','.aaaaaallll.ll'];
  const DOGH = ['..k.......k..','.kkk.....kkk.','.kKkkkwwkkkk.','kkkkkkwwkkkkk','kkkkkkwwkkkk.','kkktewwwtekk.','kkkkewwwwekk.','.kkkwwwwwwww.','..kwwwwwwkkk.','...wwwwwwwk..','....wwmmw....'];
  const DOGB = ['..kkkkkkkkkkkkWWW..','.kkKKkkkkKKkkkWWWW.','kkKkkkkkkkkkkkWWWWW','kkkkkkkkkkkkkkWWWWW','kkkkkkkkkkkkkWWWWWW','.kkkkkkkkkkkkvWWWW.','..k.kWvWWvWvvvWW...'];
  const DOGS = ['......kkkWWW..','.....kkkWWWWW.','....kkkkWWWWWW','...kkKkkWWWWWW','..kkKkkkkWWWWW','..kkkkkkkvWWW.','.kkkkkkkkkWWW.','.kkkkkkkkkWW..','.kkkkkkkk.WW..','.kkkkkkkk.WW..','.kkkkWWWW.WWW.'];

  const mk = (w,h) => { const c=document.createElement('canvas'); c.width=w; c.height=h; return [c,c.getContext('2d',{willReadFrequently:true})] };
  const map = (g,m,x,y) => m.forEach((r,j)=>{ for(let i=0;i<r.length;i++) if(r[i]!='.'){ g.fillStyle=P[r[i]]; g.fillRect(x+i,y+j,1,1) } });
  const box = (g,c,x,y,w,h) => { g.fillStyle=P[c]||c; g.fillRect(Math.round(x),Math.round(y),w,h) };
  const limb = (g,c,x0,y0,x1,y1,w) => { const n=Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1); for(let i=0;i<=n;i++) box(g,c,x0+(x1-x0)*i/n,y0+(y1-y0)*i/n,w,w) };
  /* one dark outline around the finished figure keeps every part looking like one sprite */
  const outline = (c,g) => { const {width:w,height:h}=c, d=g.getImageData(0,0,w,h), s=d.data, o=new Uint8Array(w*h);
    for(let i=0;i<w*h;i++) o[i]=s[i*4+3]>0; for(let y=0;y<h;y++) for(let x=0;x<w;x++){ const i=y*w+x; if(o[i]) continue;
      if((x&&o[i-1])||(x<w-1&&o[i+1])||(y&&o[i-w])||(y<h-1&&o[i+w])){ s[i*4]=36; s[i*4+1]=26; s[i*4+2]=52; s[i*4+3]=255 } } g.putImageData(d,0,0) };

  const FR = 12, cache = {};
  /* pose: stand | walk | run | jump */
  const person = (who,pose,f) => { const key=who+pose+f; if(cache[key]) return cache[key];
    const [c,g]=mk(36,42), a=f/FR*2*Math.PI, girl=who=='girl', run=pose=='run', jump=pose=='jump', still=pose=='stand';
    const lean=run?2:0, up=still?0:Math.round(Math.abs(Math.sin(a))*(run?2:1)), x=12, y=2+2-up, by=y+13, hip=by+7, ground=38;
    const amp=still?0:run?7:4, lift=run?5:3, pant=girl?'j':'t', pantD=girl?'J':'T', shoe=girl?'b':'e';
    const leg=(ph,cc,hx)=>{ let fx,fy; if(jump){ fx=hx+(ph?5:-4); fy=ph?hip+4:hip+6 } else { fx=hx+Math.cos(a+ph)*amp; fy=ground-2-Math.max(0,-Math.sin(a+ph))*lift*(still?0:1) }
      const kx=(hx+fx)/2+(still?0:run?2:1), ky=(hip+fy)/2; limb(g,cc,hx,hip,kx,ky,3); limb(g,cc,kx,ky,fx,fy-1,3); box(g,shoe,fx-1,fy,5,2) };
    const arm=(ph,cc)=>{ const sx=x+3+lean, sy=by+3; let hx,hy; if(jump){ hx=sx+(ph?-5:6); hy=sy-(ph?1:8) } else { hx=sx+Math.cos(a+ph)*(still?0:run?6:4); hy=sy+(run?3:5) } limb(g,cc,sx,sy,hx,hy,3); box(g,'s',hx,hy+(jump?-2:2),3,2) };
    arm(0,girl?'C':'G'); leg(Math.PI,pantD,x+4); leg(0,pant,x+2);
    if(girl){ const sw=still?0:Math.round(Math.sin(a*2)*1), ox=x-2+lean, oy=y+5; const back=run||jump?3:1; [[0,0,3,3],[-back,1+sw,4,4],[-back-1,4+sw,4,4],[-back,8+sw,3,2]].forEach(b=>box(g,'h',ox+b[0],oy+b[1],b[2],b[3])); box(g,'y',ox+1,oy,2,3) }
    map(g,BODY[who],x+(run?1:0),by); arm(Math.PI,girl?'c':'g');
    if(girl){ const sw=still?0:Math.round(Math.sin(a*2)); box(g,'y',x-2-(run?3:0),by+1+sw,4+(run?3:0),2); box(g,'Y',x-3-(run?3:0),by+2+sw,3,2) }
    map(g,HEAD[who],x-2+lean,y); outline(c,g); return cache[key]=c };

  const pet = (who,pose,f) => { const key=who+pose+f; if(cache[key]) return cache[key];
    const [c,g]=mk(46,34), a=f/FR*2*Math.PI, cat=who=='cat', base=30;
    const tail=(tx,ty,w)=>{ if(cat){ const pts=pose=='sit'?[[0,0],[-3,1],[-5,-1+w*.6],[-6,-4+w]]:pose=='run'?[[0,0],[-4,-1],[-8,-1+w],[-11,-3+w]]:[[0,0],[-3,-2],[-4,-6],[-3+w,-10],[-1+w,-12]];
        for(let i=1;i<pts.length;i++) limb(g,i%2?'a':'d',tx+pts[i-1][0],ty+pts[i-1][1],tx+pts[i][0],ty+pts[i][1],3) }
      else { const pts=pose=='sit'?[[0,0],[-4,1],[-8,-1+w]]:pose=='run'?[[0,0],[-5,0],[-10,-1+w]]:[[0,0],[-4,-3],[-7,-7+w]]; limb(g,'k',tx,ty,tx+pts[1][0],ty+pts[1][1],4); limb(g,'k',tx+pts[1][0],ty+pts[1][1],tx+pts[2][0],ty+pts[2][1],5); box(g,'W',tx+pts[2][0]-2,ty+pts[2][1],4,4) } };
    if(pose=='sit'||pose=='sleep'){ const w=pose=='sleep'?0:Math.sin(a)*2; tail(12,base-3,w); map(g,cat?CATS:DOGS,10,base-11+1); const dip=pose=='sleep'?1:0; map(g,cat?(pose=='sleep'||f==0?CATZ:CATH):DOGH,cat?14:13,base-19-(cat?0:1)+dip); outline(c,g); return cache[key]=c }
    const run=pose=='run'||pose=='jump', bob=pose=='stand'?0:Math.round(Math.sin(a*(run?1:2))*(run?1.6:.6)), B=cat?CATB:DOGB, len=B[0].length, x=11, y=base-(cat?12:14)-bob, hip=y+(cat?4:5), foot=(h,ph,front,cc)=>{
      let fx,fy; if(pose=='jump'){ fx=h+(front?6:-6); fy=hip+4 } else if(run){ fx=h+Math.cos(a+ph)*6; fy=base-2-Math.max(0,-Math.sin(a+ph))*4 } else { fx=h+(pose=='stand'?0:Math.cos(a+ph)*3); fy=base-2-(pose=='stand'?0:Math.max(0,-Math.sin(a+ph))*2) }
      limb(g,cc,h,hip,(h+fx)/2+(front?0:-1),(hip+fy)/2,3); limb(g,cc,(h+fx)/2+(front?0:-1),(hip+fy)/2,fx,fy,2); box(g,cat?'l':'W',fx,fy,4,2) };
    const fr=x+len-5, bk=x+2, off=run?.9:Math.PI;
    foot(fr-2,off+(run?0:Math.PI/2),1,cat?'d':'v'); foot(bk+2,run?Math.PI+off:off,0,cat?'d':'k');
    tail(x,y+2,pose=='stand'?Math.sin(a)*2:Math.sin(a*2)*1.4); map(g,B,x,y);
    foot(fr,run?0:Math.PI/2,1,cat?'a':'W'); foot(bk,run?Math.PI:0,0,cat?'a':'k');
    map(g,cat?CATH:DOGH,x+len-(cat?6:7),y-(cat?7:8)); outline(c,g); return cache[key]=c };

  const COIN = [7,5,2,5].map((w,i)=>big=>{ const k='coin'+i+big; if(cache[k]) return cache[k]; const h=big?11:7, W=Math.max(2,Math.round(w*(big?1.3:.85))), [c,g]=mk(13,14), x=Math.floor((13-W)/2), y=Math.floor((14-h)/2);
    box(g,'y',x,y+1,W,h-2); if(W>2) box(g,'y',x+1,y,W-2,h); box(g,'Y',x+W-1,y+1,1,h-2); if(W>4){ box(g,'Y',x+Math.floor(W/2),y+2,1,h-4); box(g,'w',x+1,y+2,1,2) } outline(c,g); return cache[k]=c });

  const DAY={sky:['#63b8ec','#86cdf2','#acdff5','#d5f0f4'],cloud:'#ffffff',cloud2:'#d3e9f6',far:'#8fbfcf',far2:'#7aafc2',mid:'#74b98a',mid2:'#5da377',leaf:'#4f9e4c',leaf2:'#367d46',leaf3:'#7fc35a',trunk:'#7b5138',grass:'#7cc552',grass2:'#5da844',grass3:'#a8df6d',dirt:'#b57a4a',dirt2:'#8f5a3a',riv:'#2f82c9',riv2:'#2569b0',riv3:'#7cc7ee',foam:'#e5f8ff',star:null};
  const NIGHT={sky:['#171a41','#1f2656','#2b356d','#3c4a85'],cloud:'#56639b',cloud2:'#465288',far:'#38477c',far2:'#303c6d',mid:'#2b5366',mid2:'#234658',leaf:'#24594e',leaf2:'#1a4343',leaf3:'#357463',trunk:'#4a3440',grass:'#3c7d58',grass2:'#2c6349',grass3:'#5da070',dirt:'#6b4a4c',dirt2:'#4f353e',riv:'#234f94',riv2:'#1b3d79',riv3:'#4f8fd0',foam:'#b5d7f5',star:'#fff3b8'};
  const rnd = n => { const x=Math.sin(n*127.1+31.7)*43758.5453; return x-Math.floor(x) };

  return (canvas) => { const g=canvas.getContext('2d'); const H=150, GY=102, RY=113; let W=320,scale=3,T=0,last=0,dist=0,pops=[],puffs=[],ph=0,seen=-1,fish=null;
    const fit=()=>{ const w=canvas.parentElement.clientWidth; scale=w<700?2:w<1500?3:4; const nw=Math.ceil(w/scale); if(!w||(canvas.width==nw&&canvas.height==H&&canvas.style.width==nw*scale+'px')) return; W=nw; canvas.width=W; canvas.height=H; canvas.style.width=W*scale+'px'; canvas.style.height=H*scale+'px'; g.imageSmoothingEnabled=false };
    fit(); const ro=new ResizeObserver(fit); ro.observe(canvas.parentElement);
    const R=(c,x,y,w,h)=>{ g.fillStyle=c; g.fillRect(Math.round(x),Math.round(y),w,h) };
    const wrap=(sp,px,fn)=>{ const i0=Math.floor(px/sp)-1; for(let i=i0;i*sp-px<W+sp;i++) fn(i,Math.round(i*sp-px)) };
    const hill=(c,c2,px,base,amp,f)=>{ for(let x=0;x<W;x++){ const u=(x+Math.floor(px))*f, h=Math.round(base-amp*(.55*Math.sin(u)+.3*Math.sin(u*2.3+1)+.15*Math.sin(u*5.1))); R(c,x,h,1,RY-h); R(c2,x,h+5+((x+Math.floor(px))%4<2?1:0),1,RY-h) } };
    const tree=(C,i,x)=>{ const s=rnd(i), t=GY-3; if(s<.18) return; if(s<.6){ const h=20+Math.floor(s*22); R(C.trunk,x+9,t-9,4,10); [[0,h*.45,22],[2,h*.7,18],[5,h*.95,12],[8,h*1.1,6]].forEach(([o,y,w],k)=>{ R(C.leaf2,x+o,t-6-y,w,h*.32|0); R(C.leaf,x+o,t-6-y,w-3,(h*.32|0)-2); R(C.leaf3,x+o+1,t-6-y,Math.max(2,w*.35|0),1) }) }
      else { R(C.trunk,x+11,t-14,4,15); [[3,-32,20,8],[0,-28,26,12],[3,-18,20,5]].forEach(b=>R(C.leaf2,x+b[0],t+b[1],b[2],b[3])); [[5,-31,14,6],[2,-27,19,8]].forEach(b=>R(C.leaf,x+b[0],t+b[1],b[2],b[3])); [[6,-30,5,2],[4,-25,3,2],[13,-26,4,1]].forEach(b=>R(C.leaf3,x+b[0],t+b[1],b[2],b[3])) } };

    /* s: {on, bpm, div, lv, cell, n, frac, len, who, pet, night, calm} */
    return (s,ms)=>{ const dt=Math.min(.1,(ms-last)/1000||0); last=ms; if(!s.calm) T+=dt; const C=s.night?NIGHT:DAY, L=s.lv.length, bps=s.bpm/60, sp=(s.bpm<100?38:s.bpm<150?44:50)/s.div;
      const beats=s.on?(s.n+s.frac)/s.div:0, run=s.bpm>=125, hero=Math.round(Math.min(W*.42,150)), hx=hero;
      if(s.on&&!s.calm) dist+=dt*bps*sp*s.div; const D=dist;
      // sky
      C.sky.forEach((c,i)=>{ const y=i*17; R(c,0,y,W,H-y); if(i) for(let x=0;x<W;x+=2) R(c,x+(i%2),y-1,1,1) });
      if(C.star){ for(let i=0;i<46;i++){ const x=rnd(i)*W,y=rnd(i+90)*52; if((Math.floor(T*2)+i)%9) R(C.star,x,y,1,1) } [[5,0,5],[7,1,5],[9,2,4],[10,3,4],[10,4,4],[10,5,4],[10,6,4],[9,7,5],[8,8,5],[1,9,11],[2,10,9],[4,11,5]].forEach(m=>R('#fff6cf',W-54+m[0],10+m[1],m[2],1)) }
      else { R('#fff3b0',W-50,12,12,16); R('#fff3b0',W-52,14,16,12); R('#ffe06b',W-49,14,10,12) }
      wrap(96,D*.06+T*2,(i,x)=>{ const y=10+Math.floor(rnd(i+7)*26), w=22+Math.floor(rnd(i)*16); R(C.cloud2,x,y+5,w+8,5); R(C.cloud,x+2,y+4,w+4,4); R(C.cloud,x+7,y,w-8,5); R(C.cloud,x+12,y-3,w-20,4) });
      hill(C.far,C.far2,D*.12,70,13,.028); hill(C.mid,C.mid2,D*.28+90,87,9,.045);
      wrap(37,D*.6,(i,x)=>tree(C,i,x));
      // bank
      R(C.grass,0,GY-3,W,11); R(C.grass3,0,GY-3,W,1); wrap(9,D,(i,x)=>{ const k=rnd(i); R(C.grass3,x,GY-4,1,1); R(C.grass3,x+2,GY-5,1,2); R(C.grass2,x+4,GY+1+k*4,3,1); if(k>.8){ R(C.grass2,x+6,GY-6,1,4); R(k>.9?'#ff8f9c':'#fff',x+5,GY-8,3,3); R('#ffd34d',x+6,GY-7,1,1) } });
      R(C.grass2,0,GY+6,W,2); wrap(6,D,(i,x)=>{ R(C.dirt,x,GY+8,6,4); R(C.dirt2,x+(i&1?1:3),GY+9,3,1); R(C.dirt2,x,GY+11,6,1); if(rnd(i)>.4) R(C.grass2,x+1,GY+8,2,1+Math.floor(rnd(i+3)*2)) });
      // coins on every beat
      const step=s.on?s.frac:0; for(let j=s.on?1:0;j<Math.ceil((W-hx)/sp)+2;j++){ const i=((s.cell+j)%L+L)%L, v=s.lv[i]; if(!v) continue; const x=hx+(j-step)*sp, big=v==3, y=GY-(big?48:v==2?27:20)+Math.round(Math.sin(T*4+j)*1); if(j-step<.12&&s.on) continue; g.drawImage(COIN[Math.floor(T*7+j)%4](big),Math.round(x-6),y) }
      if(s.on&&s.n!=seen){ seen=s.n; const v=s.lv[s.cell]; if(v){ pops.push({t:0,y:GY-(v==3?44:v==2?24:17),b:v==3}); if(run&&!s.calm) puffs.push({x:hx-10,t:0}) } if(v==3&&s.n&&Math.floor(s.n/L)%4==0&&!s.calm) fish={t:0,x:W*.68} }
      // figures
      const toNext=(1-step)*s.len, since=step*s.len, nextV=s.lv[(s.cell+1)%L], air=Math.min(.3,.42/bps); let up=0,jump=false; const arc=(d,h)=>{ if(d<air){ const q=1-(d/air)**2; if(q*h>up){ up=q*h; jump=h>10 } } };
      if(s.on&&!s.calm){ if(nextV==3) arc(toNext,20); else if(nextV==2&&s.div==1) arc(toNext,4); if(s.lv[s.cell]==3) arc(since,20); else if(s.lv[s.cell]==2&&s.div==1) arc(since,4) }
      ph=beats*(s.bpm<70?1:.5); const f=((Math.floor(ph*FR)%FR)+FR)%FR, idle=Math.floor(T*3)%FR;
      let pup=0,pj=false; if(s.on&&!s.calm){ const d=nextV==3?toNext-.09:9, e=s.lv[s.cell]==3?Math.abs(since-.09):9, q=Math.min(Math.abs(d),e); if(q<air*.8){ pup=(1-(q/(air*.8))**2)*11; pj=pup>3 } }
      const pp=person(s.who,!s.on?'stand':jump?'jump':run?'run':'walk',!s.on?0:f), breathe=!s.on&&Math.floor(T*1.6)%2?1:0;
      const pt=pet(s.pet,!s.on?(T%24>14?'sleep':'sit'):pj?'jump':run?'run':'walk',!s.on?idle:(f+3)%FR);
      const px=hx-20, py=GY+2-38-Math.round(up)+breathe, qx=hx-62, qy=GY+4-30-Math.round(pup);
      R('rgba(20,30,60,.22)',hx-9+up*.2,GY+1,19-up*.4,2); R('rgba(20,30,60,.22)',qx+12,GY+3,24-pup*.4,2);
      puffs=puffs.filter(p=>(p.t+=dt)<.5); puffs.forEach(p=>{ p.x-=dt*bps*sp*s.div; const k=p.t/.5, z=Math.ceil(4*(1-k)); R('#f3e6cf',p.x,GY-k*7,z,z); R('#f3e6cf',p.x-5,GY+1-k*4,z,z) });
      if(s.on&&s.bpm>=170&&!s.calm) for(let i=0;i<5;i++){ const x=(hx-60-(T*260+i*53)%130); R(s.night?'#9fb3e8':'#ffffff',x,GY-34+i*7,14,1) }
      g.drawImage(pt,qx,qy); g.drawImage(pp,px,py);
      if(s.on&&s.bpm>=190&&!s.calm&&Math.floor(T*5)%2){ R('#bfeaff',hx-14,py+3,2,3); R('#bfeaff',hx-17,py+8,2,2) }
      if(!s.on&&T%24>14){ const k=(T%2)/2; g.fillStyle='#fff'; [[0,0],[1,0],[2,0],[1,1],[0,2],[1,2],[2,2]].forEach(([a,b])=>R(s.night?'#fff':'#2a2140',qx+38+a+k*4,qy+4-k*8+b,1,1)) }
      if(s.on&&s.bpm<70&&!s.calm){ const bx=hx+22+Math.sin(T*1.3)*9, y=GY-38+Math.sin(T*2.1)*6, o=Math.floor(T*8)%2; R('#ff9fb0',bx-(o?3:2),y,o?3:2,3); R('#ff9fb0',bx+1,y,o?3:2,3); R('#2a2140',bx,y,1,4) }
      pops=pops.filter(p=>(p.t+=dt)<.35); pops.forEach(p=>{ const k=p.t/.35, r=3+k*9; [[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]].slice(0,p.b?8:4).forEach(([a,b])=>R(k<.5?'#fff':'#ffd34d',hx+a*r,p.y+6+b*r,p.b?2:1,p.b?2:1)) });
      // river: bands, moving crests and a rippled reflection
      const fl=T*(s.on?10+s.bpm*.22:9)+D*.9; R(C.riv,0,RY,W,H-RY); R(C.riv2,0,RY+15,W,H-RY-15); R(C.foam,0,RY,W,1);
      g.globalAlpha=.34; for(let y=0;y<26;y++){ const w=Math.round(Math.sin(y*.8+T*5)*(1+y*.09)); g.drawImage(pp,0,38-y*1.35,36,1.4,px+w,RY+1+y+up*.35,36,1); if(y<22) g.drawImage(pt,0,30-y*1.35,46,1.4,qx+w,RY+1+y+pup*.35,46,1) } g.globalAlpha=1;
      for(let r=0;r<6;r++){ const y=RY+3+r*6, spd=.55+r*.17, gap=30+r*7; wrap(gap,fl*spd+r*13,(i,x)=>{ const w=5+Math.floor(rnd(i+r*31)*(7+r*2)), b=Math.round(Math.sin(T*3+i+r)); R(C.riv3,x,y+b,w,1); R(C.riv3,x+2,y+b-1,Math.max(2,w-5),1); if(rnd(i*3+r)>.55) R(C.foam,x+3,y+b-1,2,1) }) }
      wrap(170,fl*.8,(i,x)=>{ const y=RY+20+Math.floor(rnd(i)*9)+Math.round(Math.sin(T*2+i)); R('#2a6e4d',x,y+1,12,3); R('#4fae62',x+1,y,10,3); R('#8fdc7e',x+2,y,4,1); if(rnd(i+5)>.4){ R('#ff9fb8',x+6,y-2,3,2); R('#fff',x+7,y-3,1,1) } });
      if(fish){ fish.t+=dt*1.15; const k=fish.t; if(k>1) fish=null; else { const x=fish.x-k*30, y=RY+14-Math.sin(k*Math.PI)*32, o=k<.5?-1:1; R('#ff8a4c',x,y,8,4); R('#ffd9a8',x+1,y+3,6,1); R('#d85f33',x+8,y+o,3,3); R('#2a2140',x+1,y+1,1,1); if(k<.15||k>.85){ R(C.foam,x-3,RY+12,2,2); R(C.foam,x+10,RY+11,2,2); R(C.foam,x+3,RY+13,5,1) } } }
      return {jump}; } };
})();
