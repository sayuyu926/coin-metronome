/* Little surprises in the scenery, on the beat.
   Two separate parts: director() decides when, from the bars that were really played, and never touches audio;
   draw() paints what was chosen. Nothing here makes a sound or changes a setting. */
(global=>{
'use strict';
/* every: checked on the first beat of every 4th or 8th bar · chance: then a dice roll ·
   bars and sec: both must have been played since the last one ended */
const LEVELS={off:null,low:{every:8,chance:.5,bars:8,sec:45},mid:{every:4,chance:.5,bars:8,sec:30}};
const dry=w=>w!=='rain'&&w!=='storm',clear=w=>w==='clear'||w==='cloudy';
/* what may appear where; e: place, weather, night, pet, items, sky (false: the stage is too low to show any) */
const KINDS={
  butterfly:e=>e.place!=='town'&&!e.night&&clear(e.weather),
  squirrel:e=>e.place==='forest'&&!e.night&&dry(e.weather)&&e.weather!=='snow',
  leaves:e=>e.place==='forest'&&e.weather!=='snow',
  spirit:e=>e.place==='forest'&&e.night&&dry(e.weather),
  rabbit:e=>e.place!=='town'&&(e.weather==='snow'||e.place==='forest'&&e.night&&dry(e.weather)),
  passer:e=>e.place==='town'&&e.weather!=='storm',
  stray:e=>e.place==='town'&&e.weather!=='storm',
  pigeons:e=>e.place==='town'&&!e.night&&dry(e.weather),
  ducks:e=>e.place==='river'&&e.weather!=='storm'&&e.weather!=='snow',
  dragonfly:e=>e.place==='river'&&!e.night&&clear(e.weather),
  star:e=>e.night&&clear(e.weather)&&e.sky!==false,
  lantern:e=>e.place==='river'&&e.night&&dry(e.weather)&&e.weather!=='snow',
  greet:()=>true,
  dance:()=>true,
  treasure:e=>e.items==='coin',
  pet:e=>e.pet!=='none'};
const eligible=e=>Object.keys(KINDS).filter(k=>KINDS[k](e));

/* beat(b): once for every beat box that is shown, with its audio-clock time.
   b: t, n (running number), cell, cells (per bar), len (seconds per box), bpm, key (meter + unit + grouping), free, scene */
function director({random=Math.random,levels=LEVELS}={}){
  let level='low';
  // switched off: gone at once, not with the next beat
  const d={get level(){return level},set level(v){level=v;if(!levels[v])end()},random,egg:null,log:null};
  let prev=null,bars=null,base=0,sinceBars=0,sinceSec=0,lastKind='';
  const end=()=>{if(d.egg){d.egg=null;sinceBars=0;sinceSec=0}},sync=()=>{prev=null;bars=null;end()},fits=scene=>scene.place===d.egg.place&&!scene.calm&&!!levels[level]&&KINDS[d.egg.kind](scene);
  const same=(b,p)=>{const k=b.n-p.n;return k>=1&&b.key===p.key&&b.cells===p.cells&&(p.cell+k)%p.cells===b.cell&&Math.abs(b.t-p.t-k*p.len)<=Math.max(.06,p.len*.3)&&Math.abs(b.bpm/base-1)<=.04?k:0};
  /* pause, seek, clock jump: whatever is shown ends and a new phrase is counted from the next first beat;
     the time since the last surprise is kept. now: a surprise that began less than a second ago was only
     started because the jump was not known yet; it does not count */
  d.stop=now=>{const e=d.egg,undo=e&&now-e.t<1;sync();if(undo)({sinceBars,sinceSec,lastKind}=e.old)};
  /* the scene was changed by hand: do not wait for the next beat either */
  d.look=scene=>{if(d.egg&&!fits(scene))end()};
  d.beat=b=>{
    const k=prev?same(b,prev):0;
    if(!k){sync();base=b.bpm}else{sinceSec+=b.t-prev.t}
    const crossed=k?Math.floor((prev.cell+k)/b.cells):0;prev=b;sinceBars+=crossed;
    if(d.egg&&(b.n>=d.egg.start+d.egg.cells||!fits(b.scene)))end();
    if(b.cell!==0){if(bars!=null)bars+=crossed;return null}
    // free time has no bars: count four beats as one
    const per=b.free?4:1;
    if(bars==null){bars=0;return null}
    bars+=crossed;
    const L=levels[d.level];
    if(!L||b.scene.calm||d.egg||bars%(L.every*per)||sinceBars<L.bars*per||sinceSec<L.sec)return null;
    if(random0()>=L.chance)return null;
    const all=eligible(b.scene),pool=all.length>1?all.filter(x=>x!==lastKind):all;
    return start(pool[Math.floor(random0()*pool.length)],b)};
  const random0=()=>d.random();
  /* one or two bars; more only when bars are too short to see anything */
  const length=(cells,len)=>{let m=1;while(m*cells*len<1.9&&m<16)m*=2;return m*cells};
  const start=(kind,b)=>{const old={sinceBars,sinceSec,lastKind};lastKind=kind;d.egg={kind,start:b.n,cells:length(b.free?4:b.cells,b.len),bar:b.free?4:b.cells,place:b.scene.place,seed:Math.floor(random0()*1e6),t:b.t,old};d.log?.push({...d.egg,old:undefined,t:b.t,cell:b.cell,bars,bpm:b.bpm});return d.egg};
  /* for tests and previews: the next bar line starts it, still on the beat */
  d.force=kind=>{const old=d.beat;d.beat=b=>{const r=old(b);if(b.cell===0&&KINDS[kind](b.scene)){d.beat=old;return start(kind,b)}return r}};
  /* what to paint at beat n + frac; per = boxes per beat of the BPM */
  d.now=(n,frac,per)=>{const e=d.egg;if(!e)return null;const c=n+frac-e.start;if(c<0||c>=e.cells)return null;return{kind:e.kind,seed:e.seed,p:c/e.cells,beat:c/per,beats:e.cells/per}};
  return d}

/* ---------- pictures: small pixel maps, two screen pixels per dot ---------- */
const PAL={o:'#3a2430',b:'#b5683a',B:'#8a4a2c',l:'#f2d3a4',w:'#ffffff',g:'#c9ced8',G:'#8d95a8',k:'#1d1a2a',y:'#f2b93b',Y:'#ffe08a',r:'#e0524a',p:'#e88fb4',P:'#b9548a',c:'#7fd3e0',C:'#3f9fb8',n:'#4d7a45',N:'#2f5a3f',s:'#d9f6ff',t:'#7a5a3a'};
const MAPS={
 squirrel:[[
'..ooo...........',
'.oBbbo..........',
'oBbbbbo....o.o..',
'oBbbBbo...oboo..',
'oBboobo..obbbbo.',
'.oBbobo..obbkbbo',
'..oBbooooobblllo',
'..oBbbbbbbbbllo.',
'...obbbbbbbllo..',
'....obbbllllo...',
'....obo.obbo....',
'.....oo..ooo....'],[
'................',
'.ooo............',
'oBbbo......o.o..',
'oBbbbo....oboo..',
'oBbbbboo.obbbbo.',
'.oBbbBbooobbkbbo',
'..ooBbbbbbbblllo',
'....obbbbbbbllo.',
'...obbbbbblllo..',
'..obbolllllobbo.',
'.obo.ooooo.oobo.',
'.oo..........oo.']],
 rabbit:[[
'........oo.oo...',
'.......owpowpo..',
'.......owpowpo..',
'.......owwowwo..',
'...oooo.owwwwo..',
'..owwwwoowwwwwo.',
'.owwwwwwwwwkwwo.',
'owwwwwwwwwwwwpo.',
'owwwwwwwwwwwwo..',
'.owwwwwwwwwoo...',
'.owwwoowwoo.....',
'..ooo..ooo......'],[
'................',
'.........oooo...',
'.......oowppwo..',
'......owwwwwwo..',
'...ooooowwwwwwo.',
'.oowwwwwwwwkwwo.',
'owwwwwwwwwwwwpo.',
'owwwwwwwwwwwwo..',
'.owwwwwwwwwwo...',
'owwwoooowwwwwo..',
'owoo.....oowwwo.',
'.o.........oooo.']],
 duck:[[
'......oooo......',
'.....oNnnno.....',
'.....onnkno.....',
'.....onnnnyyo...',
'......owwoyo....',
'oo...obbbo......',
'obooobbbbbo.....',
'obggggGbbbbo....',
'.ogGGGggbblo....',
'..olggggllo.....',
'...oooooo.......']],
 pigeon:[[
'.oo.............',
'.oGGoo..........',
'..oGGGGo..ooo...',
'...oGGGGoogggo..',
'oo..oGGGgggkgyo.',
'oGGooggggggggo..',
'.oGGggggggggo...',
'..oooggggggo....',
'.....oooooo.....'],[
'................',
'..........ooo...',
'.........ogggo..',
'oo..ooooogggkgyo',
'oGGogggggggggo..',
'.oGGGGgggggggo..',
'..ooGGGGGgggo...',
'...oGGGGGooo....',
'..oGGGoo........',
'..ooo...........']],
 butterfly:[[
'oo....oo',
'oYyo.oYyo',
'oyyyoyyyo',
'.oryoyro.',
'..oyoyo..',
'.oyyoyyo.',
'.ooo.ooo.'],[
'...oo.oo.',
'..oYooYo.',
'..oyyoyo.',
'...orooo.',
'...oyoo..',
'..oyoyo..',
'..oo.oo..']],
 dragonfly:[[
'....ss.ss....',
'....sss.ss...',
'.....ss.ss...',
'CcCcCcCcCcCko',
'.....ss.ss...',
'....sss.ss...',
'....ss.ss....'],[
'.............',
'...sssss.s...',
'....ssssss...',
'CcCcCcCcCcCko',
'....ssssss...',
'...sssss.s...',
'.............']],
 note:[['...kkkk','...kkkk','...k..k','...k..k','...k..k','.kkk.kk','.kk..kk']],
 heart:[['.rr.rr.','rwrrrrr','rrrrrrr','.rrrrr.','..rrr..','...r...']],
 bang:[['..kk..','..kk..','..kk..','..kk..','......','..kk..']],
 gem:[['...B...','..ByB..','BByyyBB','.ByyyB.','.ByByB.','.B...B.']]};
const cache={},rnd=n=>{const x=Math.sin(n*91.7+17.3)*43758.5453;return x-Math.floor(x)};
const sprite=(name,frame,light,key,z=2)=>{const id=[name,frame,key,z].join();if(cache[id])return cache[id];const ids=Object.keys(cache);if(ids.length>60)delete cache[ids[0]];
  const m=MAPS[name][frame%MAPS[name].length],c=document.createElement('canvas');c.width=Math.max(...m.map(r=>r.length))*z;c.height=m.length*z;const g=c.getContext('2d');
  m.forEach((row,y)=>[...row].forEach((ch,x)=>{if(ch==='.')return;const h=PAL[ch],v=[1,3,5].map((i,k)=>Math.round(parseInt(h.slice(i,i+2),16)*(light?(light[k]*.65+255*.35)/255:1)));g.fillStyle=`rgb(${v})`;g.fillRect(x*z,y*z,z,z)}));return cache[id]=c};
const put=(g,c,x,y,flip)=>{x=Math.round(x);y=Math.round(y);if(!flip)return g.drawImage(c,x,y);g.save();g.translate(x+c.width,y);g.scale(-1,1);g.drawImage(c,0,0);g.restore()};
const dot=(g,c,x,y,z,a=1)=>{g.globalAlpha=Math.max(0,Math.min(1,a));g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),z,z);g.globalAlpha=1};
const ease=(p,a=.12)=>Math.min(1,p/a,(1-p)/a);          // comes in and leaves again
const hop=b=>Math.abs(Math.sin(b*Math.PI));             // lands on every beat

/* e: W,H,G ground,hx hero,up hero's jump,pup pet's jump,L light,lk its key,sheet(),others,petX */
function draw(layer,g,s,e){
  const k=s.egg;if(!k)return;const {p,beat,seed}=k,f=Math.floor(beat*2)%2,sp=(n,fr=f,z)=>sprite(n,fr,e.L,e.lk,z),fast=s.bpm>=150?beat/2:beat;
  if(layer==='sky'){
    if(k.kind!=='star')return;for(let i=0;i<2;i++){const u=(p-.08-i*.42)/.4;if(u<=0||u>=1)continue;const x0=e.W*(.35+.5*rnd(seed+i)),y0=e.H*(.06+.1*rnd(seed+i+5)),x=x0-u*e.W*.32,y=y0+u*e.H*.17;for(let q=0;q<26;q++)dot(g,q<3?'#fffbe0':'#cfe2ff',x+q*4,y-q*2.1,q<2?3:2,(1-q/26)*Math.sin(u*Math.PI)*1.2)}return}
  if(layer==='far'){
    if(k.kind==='butterfly')for(let i=0;i<3;i++){const u=p*1.3-i*.13,x=e.W*(1.02-u*1.05),y=e.G-74-i*22-Math.sin(u*9+i)*16-hop(fast+i*.5)*8;put(g,sprite('butterfly',Math.floor(beat*4+i)%2,e.L,e.lk,3),x,y)}
    else if(k.kind==='dragonfly'){const u=p,x=e.W*(1.05-u*1.15),y=e.G-96+Math.sin(u*11)*18-Math.floor(fast)%2*10;put(g,sp('dragonfly',Math.floor(beat*8)%2,3),x,y,true)}
    else if(k.kind==='squirrel'||k.kind==='rabbit'){const c=sp(k.kind,f,3),x=e.W+20-p*(e.W+90),y=e.G-c.height+2-hop(fast)*16;put(g,c,x,y,true)}
    else if(k.kind==='leaves'){const n=26;for(let i=0;i<n;i++){const u=p*1.5-rnd(seed+i)*.5;if(u<0||u>1)continue;const x=e.W*(1.05-u*1.2)+rnd(i+seed)*60,y=e.G-150+rnd(i*3+seed)*120+Math.sin(u*8+i)*20-hop(fast)*6;g.globalAlpha=ease(u);g.fillStyle=['#e0b13c','#cf7a34','#b8cf4a','#a8492e'][i%4];const w=Math.floor(beat*2+i)%2?6:3;g.fillRect(Math.round(x),Math.round(y),w,4);g.globalAlpha=1}}
    else if(k.kind==='spirit'){const x=e.W*(.86-p*.2),y=e.G-120-hop(fast)*12,a=ease(p,.2),glow=g.createRadialGradient(x,y,0,x,y,34);glow.addColorStop(0,`rgba(190,255,214,${.6*a})`);glow.addColorStop(1,'rgba(190,255,214,0)');g.fillStyle=glow;g.fillRect(x-34,y-34,68,68);
      for(const [dx,dy,w,h] of [[-8,-10,16,4],[-12,-6,24,12],[-10,6,6,4],[-2,6,4,4],[4,6,6,4]])dotRect(g,'#ecfff2',x+dx,y+dy,w,h,a*.92);dotRect(g,'#2f5a4f',x-6,y-3,3,5,a);dotRect(g,'#2f5a4f',x+3,y-3,3,5,a)}
    else if(k.kind==='pigeons')for(let i=0;i<4;i++){const u=Math.max(0,p*1.25-.1-i*.05),c=sprite('pigeon',Math.floor(beat*4+i)%2,e.L,e.lk);put(g,c,e.W*.74+i*34-u*e.W*.3,e.G-18-u*u*e.H*.75-(u?0:hop(fast+i*.3)*4),true)}
    else if(k.kind==='stray'){const n=s.pet==='cat'?'dog':s.pet==='dog'?'cat':seed%2?'cat':'dog',i=e.sheet(n);if(i){const x=e.W+20-p*(e.W+170),fr=Math.floor(beat*2)%2?4:2,h=i.height;put(g,cut(i,(s.bpm>=125?(f?4:3):fr)*128,128,h,n+fr+f+e.lk),x,e.G-h+4-hop(fast)*4,true)}}
    else if(k.kind==='passer'){const list=e.others,i=e.sheet('chars/'+list[seed%list.length]+'00');if(i){const x=e.W+30-p*(e.W+190),near=Math.abs(x+64-e.hx-120)<90,fr=near?0:2+Math.floor(beat*2)%4;put(g,cut(i,fr*128,128,128,'p'+list[seed%list.length]+fr+e.lk),x,e.G-128-(near?hop(fast)*8:0),true);if(near)bubble(g,'note',x+74,e.G-150-hop(fast)*8)}}
    return}
  if(layer==='water'){if(k.kind==='ducks')for(let i=0;i<4;i++){const c=sprite('duck',0,e.L,e.lk,i?2:3),x=e.W+10-p*(e.W*.75)+(i?i*40+20:0),y=e.H-50-(i?-11:0)-hop(fast+i*.25)*2;put(g,c,x,y,true);dotRect(g,'#dff6ff',x+2,y+c.height,c.width-4,1,.6)}
    else if(k.kind==='lantern')for(let i=0;i<5;i++){const x=e.W*(1.05-p*.7)+i*74+rnd(seed+i)*30,y=e.H-44+(i%3)*9-hop(fast+i*.2)*2,a=ease(p,.12),q=g.createRadialGradient(x,y,0,x,y,30);q.addColorStop(0,`rgba(255,190,90,${.55*a})`);q.addColorStop(1,'rgba(255,190,90,0)');g.fillStyle=q;g.fillRect(x-30,y-30,60,60);dotRect(g,'#6b2f1c',x-9,y+6,18,3,a);dotRect(g,'#e0702f',x-7,y-8,14,14,a);dotRect(g,'#ffd37a',x-4,y-5,8,9,a);dotRect(g,'#fff6cf',x-2,y-2,4,5,a);dotRect(g,'#ffcf7a',x-6,y+13,12,2,a*.5)}
    return}
  // front: beside the head, on the side where no coins arrive
  const a=ease(p,.1),by=e.G-154-e.up*.6-hop(fast)*3;
  if(k.kind==='greet'||k.kind==='dance')bubble(g,k.kind==='dance'?'note':'heart',e.hx-66,by,a);
  else if(k.kind==='treasure'){bubble(g,p<.3?'bang':'gem',e.hx-66,by,a);const u=(p-.15)/.6;if(u>0&&u<1){const x=e.hx-74-u*30,y=e.G-14-Math.sin(u*Math.PI)*84,w=[12,8,3,8][Math.floor(beat*4)%4];dotRect(g,'#94501a',x-w/2-1,y-7,w+2,14,1);dotRect(g,'#ffcf4a',x-w/2,y-6,w,12,1);dotRect(g,'#fff3b0',x-w/2,y-6,Math.max(1,w/3),12,1);for(let i=0;i<5;i++)dot(g,'#fff6cf',x+Math.cos(i*1.26+beat)*14,y+Math.sin(i*1.26+beat)*14,2,1-u)}}
  else if(k.kind==='pet')bubble(g,'heart',e.petX+18,e.G-96-e.pup-hop(fast)*6,a)}
const dotRect=(g,c,x,y,w,h,a)=>{g.globalAlpha=Math.max(0,Math.min(1,a));g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h));g.globalAlpha=1};
const cut=(i,x,w,h,key)=>{const id='cut'+key+x;if(cache[id]?.src===i)return cache[id];const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d').drawImage(i,x,0,w,h,0,0,w,h);c.src=i;const ids=Object.keys(cache);if(ids.length>60)delete cache[ids[0]];return cache[id]=c};
const bubble=(g,name,x,y,a=1)=>{const c=sprite(name,0,null,'bubble'),w=c.width+12,h=c.height+10;dotRect(g,'#2a1c30',x+2,y-2,w-4,h+4,a);dotRect(g,'#2a1c30',x,y,w,h,a);dotRect(g,'#fffdf4',x+2,y,w-4,h,a);dotRect(g,'#fffdf4',x+2,y+2,w-4,h-4,a);dotRect(g,'#2a1c30',x+w-10,y+h+2,6,4,a);dotRect(g,'#fffdf4',x+w-9,y+h,4,4,a);g.globalAlpha=a;g.drawImage(c,Math.round(x+6),Math.round(y+5));g.globalAlpha=1};
/* the character faces us: once for a greeting, every other beat in a dance */
const pose=k=>!k?null:k.kind==='greet'?(k.beat<Math.min(2,k.beats/2)?{front:true}:null):k.kind==='dance'?{front:Math.floor(k.beat)%2===0,hop:hop(k.beat)*7}:k.kind==='pet'?{pet:hop(k.beat)*12}:null;
const api={LEVELS,KINDS,eligible,director,draw,pose};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else global.SceneEggs=api;
})(typeof globalThis!=='undefined'?globalThis:this);
