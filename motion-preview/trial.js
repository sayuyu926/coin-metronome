/* Character and companion animation trial. One position in main beats (pos) drives the scene, the close-ups and the clicks. */
{
const $=i=>document.getElementById(i),KEY='garment-trial:v1';
const NAME={1:'探險家',2:'旅行家',3:'狐狸',4:'攝影師',5:'星星學徒',6:'浣熊'},PET={cat:'虎斑貓',dog:'邊牧',none:'自己走'},GAIT=[['walk','走路',0],['brisk','快步走',70],['run','跑步',125],['sprint','衝刺',190]];
/* per: cells in one main beat; sub: clicks in one cell */
const METER={'44':{lv:[3,1,2,1],per:1,denom:4,groups:[1,1,1,1],sub:1},'44s':{lv:[3,1,2,1],per:1,denom:4,groups:[1,1,1,1],sub:2},'44r':{lv:[3,1,0,1],per:1,denom:4,groups:[1,1,1,1],sub:1},'68':{lv:[3,0,0,2,0,0],per:3,denom:8,groups:[3,3],sub:0}};
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const st={who:2,bpm:64,rate:1,old:false,place:'river',hour:'10',meter:'44',items:'coin',pet:'cat',idle:'sit',hop:false,ground:'mint',marks:[],memo:''},layers={back:true,body:true,front:true},parts={tail:true,hind:true,fore:true,body:true,head:true,ears:true};
try{const o=JSON.parse(localStorage.getItem(KEY))||{};for(const k in st)if(typeof o[k]===typeof st[k])st[k]=o[k];if(!NAME[st.who])st.who=2;if(!PET[st.pet])st.pet='cat';if(!METER[st.meter])st.meter='44';if(!Array.isArray(st.marks))st.marks=[];st.bpm=Math.min(300,Math.max(20,+st.bpm||64))}catch{}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch{}};
const gaitOf=b=>GAIT.findLast(g=>b>=g[2]),id=()=>'0'+st.who,file=l=>`garment/${id()}-${gaitOf(st.bpm)[0]}-${l}`,petFile=l=>`pets/${st.pet}-${rest?st.idle:gaitOf(st.bpm)[0]}-${l}`;

/* position and clock: the audio clock while the clicks are on, the page clock otherwise */
let rest=false,restAt=0,playing=!calm,pos=0,lag=0,base={t:0,p:0},ctx=null,out=null,sound=false,onAudio=false,ramp=false,rampAt=0,pulse=0,hits=[];
/* sound leaves the speaker a little after it is scheduled (much later with Bluetooth): the picture waits for it */
const clock=()=>onAudio?ctx.currentTime-lag:performance.now()/1000,speed=()=>st.bpm*st.rate/60;
const read=()=>{if(rest)return pos;if(onAudio){const l=Math.min(.5,ctx.outputLatency||ctx.baseLatency||0);if(Math.abs(l-lag)>.012)lag=l}if(playing)pos=Math.max(0,base.p+(clock()-base.t)*speed());return pos};
const rate=()=>METER[st.meter].per*Math.max(1,METER[st.meter].sub);
const cancel=()=>{for(const h of hits)if(h.t>ctx.currentTime)try{h.o.stop()}catch{}hits=[]};
const rebase=()=>{base={t:clock(),p:pos};if(ctx)cancel();pulse=Math.ceil(pos*rate()-1e-4)};
/* change something that affects the clock without losing the place in the step */
const change=f=>{read();f();rebase()};
const coin=(t,l)=>{const v=[.07,.13,.2,.3][l],r=880*(l===3?2:l===0?.5:1),o=ctx.createOscillator(),g=ctx.createGain();o.type='triangle';o.frequency.value=r;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v,t+.001);g.gain.exponentialRampToValueAtTime(.0004,t+.12);o.connect(g).connect(out);o.start(t);o.stop(t+.13);hits.push({o,t})};
const pump=()=>{if(!onAudio||!playing||rest)return;const m=METER[st.meter],now=ctx.currentTime;hits=hits.filter(h=>h.t>now-.3);for(;;){const t=base.t+(pulse/rate()-base.p)/speed();if(t>now+.15)return;const sub=Math.max(1,m.sub),c=Math.floor(pulse/sub)%m.lv.length,l=m.lv[c];if(l&&t>now-.02)coin(Math.max(t,now),pulse%sub?0:l);pulse++}};
setInterval(pump,25);
const setSound=async on=>{if(on){try{ctx??=new(window.AudioContext||webkitAudioContext)();if(!out){out=ctx.createGain();out.connect(ctx.destination)}try{if(navigator.audioSession)navigator.audioSession.type='ambient'}catch{}await ctx.resume()}catch{return}}change(()=>{sound=onAudio=on});if(!on&&ctx)cancel();ui()};

const img={},pic=n=>{let i=img[n];if(!i){i=img[n]=new Image();i.src='assets/'+n+'.webp'}return i.complete&&i.naturalWidth?i:null};
const both=n=>{pic(n);Scene.sheet(n)};
const preload=()=>{for(const g of GAIT)for(const l of ['full','back','body','front','fabric'])both(`garment/${id()}-${g[0]}-${l}`);if(st.pet!=='none')for(const a of [...GAIT.map(g=>g[0]),'sit','sleep'])for(const l of ['full',...Object.keys(parts)])both(`pets/${st.pet}-${a}-${l}`)};

const paint=Scene($('scene')),ctxs=[0,1,2,3].map(i=>{const g=$('v'+i).getContext('2d');g.imageSmoothingEnabled=false;return g});
const wipe=(g,w,h)=>{g.clearRect(0,0,w,h);if(st.ground==='grid')for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4){g.fillStyle=(x+y)%8?'#9a9a9a':'#d4d4d4';g.fillRect(x,y,4,4)}};
/* close-ups: 120 × 148 px around the anchor (80,148), three times as large */
const view=(g,draw)=>{g.setTransform(3,0,0,3,0,0);wipe(g,120,148);g.fillStyle='#1a102444';g.fillRect(0,144,120,1);g.translate(-20,-4);draw(g)};
const pview=(g,draw)=>{g.setTransform(3,0,0,3,0,0);wipe(g,128,104);g.fillStyle='#1a102444';g.fillRect(0,94,128,1);draw(g)};
const pctx=[0,1,2].map(i=>{const g=$('p'+i).getContext('2d');g.imageSmoothingEnabled=false;return g});
const petViews=k=>{const cell=(g,n)=>{const i=pic(n);if(i)g.drawImage(i,k%16*128,(k>>4)*96,128,96,0,0,128,96)};pview(pctx[0],g=>cell(g,petFile('full')));pview(pctx[1],g=>{for(const l in parts)if(parts[l])cell(g,petFile(l))});pview(pctx[2],g=>{const i=pic(st.pet);if(i)g.drawImage(i,oldPet()*128,0,128,96,0,4,128,96)})};
const closeups=k=>{const cell=(g,n)=>{const i=pic(n);if(i)g.drawImage(i,k%16*160,(k>>4)*160,160,160,0,0,160,160)};
  view(ctxs[0],g=>cell(g,file('full')));view(ctxs[1],g=>{for(const l in layers)if(layers[l])cell(g,file(l))});view(ctxs[2],g=>{cell(g,file('back'));cell(g,file('fabric'))});
  view(ctxs[3],g=>{const i=pic(`chars/${st.who}0${st.bpm>=160?1:0}`);if(!i)return;const ph=pos*(st.bpm<80?1:.5),run=st.bpm>=125,fr=Math.floor(ph*4+.5)%4,up=Math.round(Math.abs(Math.sin(ph*Math.PI*2))*(run?4:1.5));g.drawImage(i,((run?6:2)+fr)*128,0,128,128,16,24-up,128,128)})};

/* the flat foot (frames 2 and 18) is on the beat */
const LEAD=2,frameOf=()=>(Math.floor(pos*16+1e-4)+LEAD)%32,posOf=k=>((k-LEAD+32)%32)/16;
/* the first picture after a beat always shows the flat foot, also when a slow screen comes late; the next one is back in time */
let lastBeat=-1;const pose=()=>{const b=Math.floor(pos+1e-6),late=playing&&b!==lastBeat&&lastBeat>=0;lastBeat=b;return late?LEAD+16*(b%2):frameOf()};
/* resting: 3.6 s a round on its own clock; the five frames of a blink take 0.3 s together */
const BLINK={cat:7,dog:17},idleFrame=s=>{const from=st.idle==='sit'?BLINK[st.pet]:-9,d=Array.from({length:32},(_,k)=>from>0?(k>=from&&k<from+5?.06:3.3/27):3.6/32);let t=s%3.6;for(let k=0;k<32;k++){if(t<d[k])return k;t-=d[k]}return 31};
/* the old drawing of the companions: five frames, as in the public beta */
const oldPet=()=>{const ph=pos*(st.bpm<80?1:.5),fr=Math.floor(ph*4+.5)%4,run=st.bpm>=125;return rest?(st.idle==='sit'?0:1):run?(fr%2?4:3):fr%2?4:2};
let shown='';
const frame=ms=>{requestAnimationFrame(frame);read();
  if(ramp&&playing&&pos>=rampAt){rampAt=Math.floor(pos/4+1e-4)*4+4;const a=[64,104,146,196],i=a.indexOf(st.bpm);change(()=>{st.bpm=a[(i+1)%4]});ui()}
  const m=METER[st.meter],x=pos*m.per+1e-6,n=Math.floor(x),L=m.lv.length,k=pose(),g=gaitOf(st.bpm),pk=rest?(playing?idleFrame((performance.now()/1000-restAt)*st.rate):idleHeld):k;
  if(rest&&playing)idleHeld=pk;
  const all=Object.values(layers).every(Boolean),whole=Object.values(parts).every(Boolean);
  const art=st.old?null:all?[file('full')]:Object.keys(layers).filter(l=>layers[l]).map(file),petArt=st.old||st.pet==='none'?null:whole?[petFile('full')]:Object.keys(parts).filter(l=>parts[l]).map(petFile);
  paint({on:!rest,bpm:st.bpm,div:m.per,lv:m.lv,denom:m.denom,groups:m.groups,cell:n%L,n,frac:x-n,len:60/st.bpm/m.per,who:st.who,pet:st.pet,skin:0,focus:st.bpm>=160,sub:m.sub,items:st.items,place:st.place,weather:'clear',hour:+st.hour,rise:6,set:18,calm,hop:st.hop,garment:art,frame:k,petArt:petArt&&petArt.length?petArt:null,petFull:petFile('full'),petFrame:pk,egg:null},ms);
  if(!rest)closeups(k);if(st.pet!=='none')petViews(pk);drawn={k,pk,beat:Math.floor(pos+1e-6)};
  const now=[pk,g[1],rest].join();if(now!==shown){shown=now;$('frame').value=pk;$('tag').textContent=rest?`${PET[st.pet]}　${st.idle==='sit'?'坐著':'趴睡'}　第 ${pk} 格`:`${NAME[st.who]}　${g[1]}　第 ${k} 格${k%16>=2&&k%16<5&&!st.hop?'　踩':''}`}};
let idleHeld=0,drawn={};

const press=(box,v)=>{for(const b of $(box).querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.v===String(v)))};
const ui=()=>{press('who',st.who);press('rate',st.rate===1?'1':st.rate===.5?'.5':'.25');const g=gaitOf(st.bpm);$('gait').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(rest?i===4:GAIT[i]===g)));press('pet',st.pet);press('hop',+st.hop);press('ground',st.ground);document.body.dataset.ground=st.ground;
  $('play').textContent=playing?'暫停':'播放';$('bpm').value=st.bpm;$('bpmv').textContent=st.bpm+' BPM';$('sound').setAttribute('aria-pressed',sound);$('old').setAttribute('aria-pressed',st.old);$('ramp').setAttribute('aria-pressed',ramp);
  for(const b of $('layers').querySelectorAll('button'))b.setAttribute('aria-pressed',layers[b.dataset.v]);for(const b of $('plays').querySelectorAll('button'))b.setAttribute('aria-pressed',parts[b.dataset.v]);for(const k of ['place','hour','meter','items','idle'])$(k).value=st[k];for(const i of ['pviews','plays'])$(i).hidden=st.pet==='none';for(const i of ['views','layers'])$(i).hidden=rest;$('marks').hidden=rest;shown='';save()};
const line=m=>`${m.rest?PET[m.pet]:NAME[m.who]+(m.pet&&m.pet!=='none'?'＋'+PET[m.pet]:'')}｜${m.gait}｜第 ${m.k} 格｜${m.text}`;
const list=()=>{$('list').replaceChildren(...st.marks.map((m,i)=>{const li=document.createElement('li'),s=document.createElement('span'),go=document.createElement('button'),x=document.createElement('button');s.textContent=line(m);go.textContent='看這格';go.onclick=()=>{stop();st.who=m.who;st.bpm=m.bpm;if(m.pet)st.pet=m.pet;rest=!!m.rest;if(rest){st.idle=m.idle;idleHeld=m.k}else pos=posOf(m.k);rebase();preload();ui();$('stage').scrollIntoView({block:'center'})};x.textContent='刪除';x.onclick=()=>{st.marks.splice(i,1);list();save()};li.append(s,go,x);return li}));$('copy').hidden=!st.marks.length;$('out').hidden=true;$('msg').textContent=''};
const stop=()=>{read();playing=false;ramp=false;if(ctx)cancel()};
const step=d=>{stop();if(rest){idleHeld=(idleHeld+d+32)%32;return ui()}let p=Math.floor(pos*16+1e-4)+d;if(p<0)p+=384;pos=p/16;rebase();ui()};
const pick=(box,f)=>$(box).onclick=e=>{const b=e.target.closest('button');if(b)f(b.dataset.v)};
pick('who',v=>{st.who=+v;preload();ui()});pick('gait',v=>{ramp=false;if(v==='rest'){read();if(ctx)cancel();rest=true;restAt=performance.now()/1000;if(st.pet==='none')st.pet='cat',preload()}else{if(rest){rest=false;rebase()}change(()=>{st.bpm=+v})}ui()});pick('pet',v=>{st.pet=v;if(v==='none'&&rest){rest=false;rebase()}preload();ui()});pick('hop',v=>{st.hop=v==='1';ui()});pick('ground',v=>{st.ground=v;ui()});pick('plays',v=>{parts[v]=!parts[v];ui()});pick('rate',v=>{change(()=>{st.rate=+v});ui()});pick('layers',v=>{layers[v]=!layers[v];ui()});
$('play').onclick=()=>{if(playing)stop();else{playing=true;rebase()}ui()};$('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('frame').oninput=e=>{stop();if(rest){idleHeld=+e.target.value;return ui()}pos=posOf(+e.target.value);rebase();ui()};
$('bpm').oninput=e=>{ramp=false;if(rest){rest=false;rebase()}change(()=>{st.bpm=+e.target.value});ui()};
$('sound').onclick=()=>setSound(!sound);$('old').onclick=()=>{st.old=!st.old;ui()};
$('ramp').onclick=()=>{ramp=!ramp;if(ramp){if(rest){rest=false;rebase()}if(!playing){playing=true;rebase()}change(()=>{st.bpm=64});rampAt=Math.ceil(pos/4)*4+4}ui()};
for(const k of ['place','hour','items','idle'])$(k).onchange=e=>{st[k]=e.target.value;ui()};$('meter').onchange=e=>{change(()=>{st.meter=e.target.value});ui()};
$('memo').value=st.memo;$('memo').oninput=e=>{st.memo=e.target.value;save()};
const add=()=>{const text=$('memo').value.trim();if(!text){$('msg').textContent='請先寫下看到的問題。';return $('memo').focus()}stop();st.marks.push({who:st.who,pet:st.pet,rest,idle:st.idle,gait:rest?(st.idle==='sit'?'坐著':'趴睡'):gaitOf(st.bpm)[1],bpm:st.bpm,k:rest?idleHeld:frameOf(),text});$('memo').value=st.memo='';list();ui()};
$('add').onclick=add;$('memo').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)add()};
$('copy').onclick=async()=>{const t='金幣節拍器動畫問題\n'+st.marks.map(line).join('\n');try{await navigator.clipboard.writeText(t);$('msg').textContent='已複製。'}catch{$('out').hidden=false;$('out').value=t;$('out').select();$('msg').textContent='請手動複製下面的文字。'}};
addEventListener('keydown',e=>{if(/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName))return;if(e.code==='Space'){e.preventDefault();$('play').click()}else if(e.key==='ArrowLeft')step(-1);else if(e.key==='ArrowRight')step(1)});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){stop();ui()}});
$('who').innerHTML=Object.entries(NAME).map(([k,n])=>`<button data-v="${k}"><i style="background-image:url(assets/chars/${k}00.webp)"></i><span>${n}</span></button>`).join('');
window.trial={drawn:()=>drawn,state:()=>({pos:read(),k:frameOf(),gait:gaitOf(st.bpm)[0],playing}),hits:()=>hits.map(h=>h.t),posAt:t=>base.p+(t-base.t)*speed()};
preload();rebase();list();ui();requestAnimationFrame(frame);
}
