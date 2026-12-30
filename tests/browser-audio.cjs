/* End-to-end checks in real Chromium: upload path and smart-follow.   node tests/browser-audio.cjs [upload|errors|live|follow|states|mic|views|i18n|eggs|self]
   Needs playwright; ffmpeg is optional (MP3/M4A). The YouTube player and the shared tab are stand-ins that play
   original synthesized pulses, so this does NOT prove anything about the real YouTube site. */
'use strict';
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {build,P}=require('./rhythm-synth.cjs'),ROOT=path.resolve(__dirname,'..'),TMP=fs.mkdtempSync(path.join(os.tmpdir(),'metro-'));
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2'};
const server=http.createServer((q,s)=>{const f=path.join(ROOT,path.normalize(decodeURIComponent(new URL(q.url,'http://x').pathname)).replace(/\/$/,'/index.html'));if(!f.startsWith(ROOT)||!fs.existsSync(f))return s.writeHead(404).end();s.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}).end(fs.readFileSync(f))});
let bad=0,checks=0;const ok=(name,v,info='')=>{checks++;if(!v)bad++;console.log((v?'ok   ':'FAIL ')+name+(info?'  '+info:''))};
const wav=(name,x,sr)=>{const b=Buffer.alloc(44+x.length*2);b.write('RIFF',0);b.writeUInt32LE(36+x.length*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(x.length*2,40);for(let i=0;i<x.length;i++)b.writeInt16LE(Math.round(x[i]*32767),44+i*2);const f=path.join(TMP,name);fs.writeFileSync(f,b);return f};
const TASK=[P(96,'4/4',4,8),P(132,'3/4',3,12),P(84,'6/8',2,12)];
const player=`window.YT={Player:class{constructor(el,o){this.o=o;this.r=1;this.v=0;this.on=false;const f=document.createElement('iframe');f.id=el;document.getElementById(el).replaceWith(f);this.f=f;window.PL=this;setTimeout(()=>o.events.onReady({}),50)}
getCurrentTime(){return this.on?this.v+(performance.now()-this.t)/1000*this.r:this.v}getDuration(){return 240}getVideoData(){return{title:'測試影片'}}sound(){window.tabSound?.(this)}
st(n){this.s=n;this.sound();this.o.events.onStateChange({data:n})}playVideo(){this.t=performance.now();this.on=true;this.st(1)}pauseVideo(){this.v=this.getCurrentTime();this.on=false;this.st(2)}end(){this.v=240;this.on=false;this.st(0)}
seekTo(x){this.v=x;this.t=performance.now();this.sound()}setPlaybackRate(r){this.v=this.getCurrentTime();this.t=performance.now();this.r=r;this.sound();this.o.events.onPlaybackRateChange({data:r})}destroy(){this.on=false;this.sound();this.f.remove()}}};onYouTubeIframeAPIReady()`;
/* the "shared tab": plays the piece at the player's own position */
const tab=({pcm,sr,mode})=>{
  window.stopped=0;const mark=s=>{for(const t of s.getTracks()){const stop=t.stop.bind(t);t.stop=()=>{window.stopped++;stop()}}return s};
  if(mode==='unsupported'){navigator.mediaDevices.getDisplayMedia=undefined;return}
  const grab=async()=>{
    if(mode==='deny')throw new DOMException('Permission denied','NotAllowedError');
    if(mode==='nomic')throw new DOMException('Requested device not found','NotFoundError');
    const c=new AudioContext(),d=c.createMediaStreamDestination();window.tabStream=d.stream;
    if(mode==='late')await new Promise(r=>window.release=r);
    if(mode==='novoice'){const v=document.createElement('canvas');v.getContext('2d');return mark(v.captureStream())}
    if(mode!=='silent'&&mode!=='late'&&mode!=='ext'){const raw=Uint8Array.from(atob(pcm),q=>q.charCodeAt(0)),x=new Int16Array(raw.buffer),b=c.createBuffer(1,x.length,sr),y=b.getChannelData(0);for(let i=0;i<x.length;i++)y[i]=x[i]/32768;let n;
      window.tabSound=p=>{try{n?.stop()}catch{}n=null;if(!p.on)return;n=c.createBufferSource();n.buffer=b;n.playbackRate.value=p.r;n.connect(d);const at=p.getCurrentTime();if(at<b.duration)n.start(0,at)};if(window.PL)window.tabSound(window.PL)}
    if(mode==='ext'){const raw=Uint8Array.from(atob(pcm),q=>q.charCodeAt(0)),x=new Int16Array(raw.buffer),b=c.createBuffer(1,x.length,sr),y=b.getChannelData(0);for(let i=0;i<x.length;i++)y[i]=x[i]/32768;const n=c.createBufferSource(),g=c.createGain();n.buffer=b;n.connect(g);g.connect(d);n.start();window.cut=on=>g.gain.value=on?0:1}
    return mark(d.stream)};
  navigator.mediaDevices.getDisplayMedia=grab;navigator.mediaDevices.getUserMedia=grab};
(async()=>{
  await new Promise(r=>server.listen(0,r));const URL0='http://localhost:'+server.address().port+'/',browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']}),only=process.argv[2];
  // timing is measured with every other page closed: a dozen animated pages would only measure this machine
  const pages=[],quiet=()=>Promise.all(pages.map(p=>p.isClosed()||p.context().close())),watch=p=>{p.errors=[];pages.push(p);p.on('pageerror',e=>p.errors.push(e.message));p.on('crash',()=>p.errors.push('page crashed'));return p},INJECT=process.env.INJECT; // see tests/browser-harness.cjs
  const open=async(live,o={})=>{const c=await browser.newContext({viewport:{width:1280,height:900},...o}),p=watch(await c.newPage());
    await c.route(u=>!u.href.startsWith(URL0)&&/^http/.test(u.href),r=>/youtube\.com/.test(r.request().url())?r.fulfill({contentType:'text/javascript',body:player}):r.abort());
    await p.addInitScript(()=>{if(location.protocol==='http:')localStorage.metro1||(localStorage.metro1=JSON.stringify({bpm:77,meter:'5/4',lv:[3,1,1,2,1],level:'adv',tab:'file',recent:[],realt:false,realw:false}))});
    if(live)await p.addInitScript(tab,live);await p.goto(URL0);await p.waitForTimeout(300);return p};
  const rows=p=>p.$$eval('.rm-segment',l=>l.map(r=>{const v=[...r.querySelectorAll('input,select')].map(i=>i.value);return{start:+v[0],bpm:+v[1],meter:v[2],unit:v[3],anchor:+v[4],note:r.querySelector('.rm-quality').textContent}}));
  const show=l=>l.map(r=>`${r.start.toFixed(2)}s ${r.bpm} ${r.meter}`).join(' | ');
  const settings=p=>p.evaluate(()=>[Math.round(document.getElementById('bpm').value||document.getElementById('bpm').textContent),document.getElementById('meter').value].join(' '));
  const status=p=>p.textContent('.rm-live-status'),say=p=>p.textContent('#status');
  const until=async(p,f,ms=20000)=>{const t=Date.now();while(Date.now()-t<ms){if(await f())return true;await p.waitForTimeout(150)}return false};
  // what the page itself has recorded: observed spans and section ends, counted per estimate
  const spy=p=>p.evaluate(()=>{window.records=0;for(const k of ['record','extend']){const f=LiveMap[k];LiveMap[k]=(...a)=>{const r=f(...a);if(r){window.records++;window.lastMap=r.map}return r}}});
  const heardSpans=p=>p.evaluate(()=>JSON.stringify([window.lastMap?.observed,window.lastMap?.sections.map(s=>[s.start,s.end])]));
  const task=build(TASK),T={
  async upload(){
    const files={WAV:wav('task.wav',task.samples,task.sr)};
    try{for(const [k,e,a] of [['MP3','mp3',['-c:a','libmp3lame','-b:a','128k']],['M4A','m4a',['-c:a','aac','-b:a','128k']]]){const f=path.join(TMP,'task.'+e);execFileSync('ffmpeg',['-loglevel','error','-y','-i',files.WAV,...a,f]);files[k]=f}}catch{console.log('skip  MP3/M4A: no ffmpeg')}
    await Promise.all(Object.entries(files).map(async([k,f])=>{const p=await open();await p.setInputFiles('#file',f);await until(p,async()=>(await rows(p)).length||/讀不出/.test(await say(p)),30000);const r=await rows(p);
      // only an optional codec this browser itself says it cannot play may be skipped
      const codec={MP3:'audio/mpeg',M4A:'audio/mp4; codecs="mp4a.40.2"'}[k];
      if(codec&&!r.length&&!p.errors.length&&/讀不出/.test(await say(p))&&!await p.evaluate(c=>document.createElement('audio').canPlayType(c),codec))return console.log('skip  '+k+': canPlayType says this browser has no such codec');
      ok('upload '+k,r.length===3&&r.every((x,i)=>Math.abs(x.bpm-[96,132,84][i])<1&&x.meter===['4/4','3/4','6/8'][i]&&(!i||Math.abs(x.start-task.truth[i].start)<.12))&&r[2].unit==='dq',show(r));ok(k+' no page errors',!p.errors.length,p.errors.join())}));
  },
  async errors(){
    const p=await open(),before=await settings(p),junk=path.join(TMP,'x.mp3');fs.writeFileSync(junk,'not audio');
    await p.setInputFiles('#file',junk);await until(p,async()=>/讀不出/.test(await say(p)));ok('unreadable file: message, settings kept',/讀不出/.test(await say(p))&&await settings(p)===before,await say(p));
    const mute=wav('silent.wav',new Float32Array(8000*20),8000);await p.setInputFiles('#file',mute);await until(p,async()=>(await rows(p)).length);const q=(await rows(p))[0];ok('silent file: low confidence shown',/需核對/.test(q.note),q.note+' / '+await say(p));
    const c=await open(),long=build([P(120,'4/4',4,600)],{sr:11025}),lf=wav('long.wav',long.samples,11025);// pressed inside the page the moment the analysis itself starts: a click from here can come after a fast machine is done
    const pressed=c.evaluate(()=>new Promise(r=>{const b=document.querySelector('.rm-progress button'),m=new MutationObserver(()=>{if(/逐段/.test(document.querySelector('.rm-progress p').textContent)){m.disconnect();const seen=b.offsetWidth>0&&!b.disabled;b.click();r(seen)}});m.observe(document.querySelector('.rm-progress'),{subtree:true,childList:true,characterData:true,attributes:true})}));await c.setInputFiles('#file',lf);
    ok('cancel appears',await pressed);await c.waitForTimeout(400);
    ok('cancel: settings kept, no timeline',await settings(c)===before&&!(await rows(c)).length&&/已取消/.test(await say(c)),await settings(c)+' / '+await say(c));
    const t0=Date.now();await c.setInputFiles('#file',lf);await until(c,async()=>(await rows(c)).length,40000);ok('retry after cancel, 20 min file',(await rows(c)).length===1,Date.now()-t0+'ms '+show(await rows(c)));
    const h=await open(),huge=wav('huge.wav',new Float32Array(3000*60*61),3000);await h.setInputFiles('#file',huge);await until(h,async()=>/太長/.test(await say(h)));ok('61 min file refused before decoding',/60 分鐘/.test(await say(h))&&await settings(h)===before,await say(h));
    // length unknown (NaN) or metadata never arriving: still refused, before or right after decoding
    for(const [name,how] of [['metadata without length','nan'],['metadata never arrives','hang']]){const u=await open();await u.evaluate(how=>{const make=document.createElement.bind(document);document.createElement=(n,...a)=>{const e=make(n,...a);if(n==='audio'){Object.defineProperty(e,'duration',{get:()=>NaN});Object.defineProperty(e,'src',{set(){if(how==='nan')setTimeout(()=>this.onloadedmetadata?.())}})}return e};
        const O=OfflineAudioContext;window.renders=0;O.prototype.startRendering=new Proxy(O.prototype.startRendering,{apply(f,t,a){window.renders++;return Reflect.apply(f,t,a)}})},how);
      const tiny=path.join(TMP,'long-'+how+'.wav'),x=new Float32Array(3000*60*61),rate=3000;fs.copyFileSync(wav('t.wav',x,rate),tiny);await u.setInputFiles('#file',tiny);await until(u,async()=>/太長|無法確認/.test(await say(u)),30000);
      ok('61 min, '+name+': refused, never resampled',/太長|無法確認/.test(await say(u))&&await u.evaluate(()=>renders)===0&&await settings(u)===before&&!(await rows(u)).length,await say(u));
      await u.setInputFiles('#file',wav('ok-'+how+'.wav',task.samples,task.sr));ok(name+': a normal file still works',await until(u,async()=>(await rows(u)).length===3,30000),show(await rows(u)))}
    ok('no page errors',!p.errors.length&&!c.errors.length&&!h.errors.length,[...p.errors,...c.errors,...h.errors].join());
  },
  async live(){
    const start=async(mode,src='分頁音訊跟拍')=>{const p=await open({mode,pcm:'',sr:22050});await p.click('[data-tab=map]');await p.click('[data-mode=smart]');await p.click('text='+src);await p.waitForTimeout(700);return p};
    await Promise.all([
      (async()=>{const p=await start('deny');ok('tab denied',/尚未授權分頁音訊/.test(await status(p)),await status(p));ok('can start again',await p.isEnabled('text=分頁音訊跟拍'))})(),
      (async()=>{const p=await start('nomic','麥克風跟拍');ok('no microphone',/找不到麥克風/.test(await status(p)),await status(p))})(),
      (async()=>{const p=await start('novoice');ok('shared without sound',/沒有取得分頁聲音/.test(await status(p))&&await p.evaluate(()=>stopped)>0,await status(p))})(),
      (async()=>{const p=await start('unsupported');ok('unsupported browser',/不支援分享分頁音訊/.test(await status(p)),await status(p))})(),
      (async()=>{const p=await start('late');await p.click('text=取消等待');await p.evaluate(()=>release());await p.waitForTimeout(400);ok('cancelled while the chooser is open: capture released',await p.evaluate(()=>stopped)>0&&!await p.evaluate(()=>RhythmLive.active))})(),
      (async()=>{const p=await start('silent');ok('silence: keeps waiting, says so',await until(p,async()=>/聽不到|等待音訊/.test(await status(p)),15000),await status(p));await p.click('text=停止跟拍');await p.waitForTimeout(200);ok('stop releases capture',await p.evaluate(()=>stopped>0&&tabStream.getTracks().every(t=>t.readyState==='ended')))})(),
      ...['fixed','sections'].map(async m=>{const p=await start('silent');await p.click(`[data-mode=${m}]`);await p.waitForTimeout(200);ok('switching to '+m+' releases capture',await p.evaluate(()=>stopped>0&&!RhythmLive.active))}),
      (async()=>{const p=await start('silent');await p.evaluate(()=>tabStream.getTracks()[0].dispatchEvent(new Event('ended')));await p.waitForTimeout(200);ok('sharing ended from the browser bar',/已結束/.test(await status(p))&&!await p.evaluate(()=>RhythmLive.active),await status(p))})()]);
  },
  async follow(){ // 100 BPM 4/4 until 60 s, then 140 BPM 3/4
    const c=build([P(100,'4/4',4,25),P(140,'3/4',3,50)],{lead:0}),pcm=Buffer.from(Int16Array.from(c.samples,v=>Math.round(v*32767)).buffer).toString('base64');
    const begin=async()=>{const p=await open({mode:'ok',pcm,sr:c.sr});await p.click('[data-tab=sync]');await spy(p);await p.fill('#q','https://www.youtube.com/watch?v=abcdefghijk');await p.click('#go');await p.waitForTimeout(400);await p.evaluate(()=>PL.playVideo());await p.click('[data-tab=map]');await p.click('[data-mode=smart]');await p.click('text=分頁音訊跟拍');return p};
    const heard=async(p,bpm,ms=16000)=>until(p,async()=>(await rows(p)).some(r=>!/尚未聆聽/.test(r.note)&&Math.abs(r.bpm-bpm)<2),ms);
    await Promise.all([
      (async()=>{const p=await begin();ok('first tempo heard',await heard(p,100),show(await rows(p)));let r=await rows(p);ok('rest of the video marked as not heard',r.length>=2&&/尚未聆聽/.test(r.at(-1).note),r.map(x=>x.note).join(' | '));
        await until(p,async()=>/^100 4\/4/.test(await settings(p)),9000);ok('main tempo and meter follow',/^100 4\/4/.test(await settings(p)),await settings(p));
        await p.evaluate(()=>PL.seekTo(80));ok('after a jump: second tempo',await heard(p,140),show(await rows(p)));r=await rows(p);const h=r.filter(x=>!/尚未/.test(x.note));ok('first part untouched, gap not heard',h.length===2&&Math.abs(h[0].bpm-100)<2&&h[0].meter==='4/4'&&/尚未聆聽/.test(r[r.indexOf(h[0])+1].note),r.map(x=>x.start+' '+x.bpm+' '+x.note.slice(0,4)).join(' | '));const late=r.find(x=>Math.abs(x.bpm-140)<2&&!/尚未/.test(x.note));
        await p.evaluate(()=>PL.seekTo(20));await p.waitForTimeout(12500);r=await rows(p);ok('jumping back leaves the later part alone',r.some(x=>Math.abs(x.start-late.start)<.05&&Math.abs(x.bpm-late.bpm)<.05)&&r.filter(x=>x.start<30&&!/尚未/.test(x.note)).every(x=>Math.abs(x.bpm-100)<2&&x.meter==='4/4'),show(r));ok('no page errors',!p.errors.length,p.errors.join())})(),
      (async()=>{const p=await begin();await heard(p,100);await p.evaluate(()=>PL.pauseVideo());await p.waitForTimeout(500);const n=show(await rows(p)),spans=await heardSpans(p);await p.waitForTimeout(5000);ok('paused: nothing is recorded',show(await rows(p))===n&&await heardSpans(p)===spans&&await p.evaluate(()=>RhythmLive.active));await p.evaluate(()=>PL.playVideo());await p.waitForTimeout(12500);ok('resumed: still 100',/^100 /.test(await settings(p)),await settings(p)+' / '+show(await rows(p)));
        await p.evaluate(()=>PL.end());await p.waitForTimeout(600);await p.evaluate(()=>{PL.v=0;PL.playVideo()});await p.waitForTimeout(500);ok('ended and replayed: listening restarts',/重新聆聽|秒|等待/.test(await status(p)),await status(p));await p.click('text=停止跟拍');await p.waitForTimeout(200);ok('stop keeps the timeline, releases capture',(await rows(p)).length>0&&await p.evaluate(()=>stopped>0))})(),
      (async()=>{const p=await begin();await p.evaluate(()=>PL.setPlaybackRate(.75));ok('0.75x speed: timeline keeps the real tempo',await heard(p,100,20000),show(await rows(p)));ok('no page errors',!p.errors.length,p.errors.join())})(),
      (async()=>{const p=await begin();await p.evaluate(()=>PL.seekTo(46));await p.waitForTimeout(31000);const r=(await rows(p)).filter(x=>!/尚未/.test(x.note));ok('tempo and meter change while playing',r.length>=2&&Math.abs(r[0].bpm-100)<2&&Math.abs(r.at(-1).bpm-140)<3&&r.at(-1).meter==='3/4'&&Math.abs(r.at(-1).start-60)<4,show(r)+'  true change 60s; now '+await settings(p))})()]);
  },
  async states(){ // editing, saving, switching sources, dropouts, cancelling
    const c=build([P(100,'4/4',4,60)],{lead:0}),pcm=Buffer.from(Int16Array.from(c.samples,v=>Math.round(v*32767)).buffer).toString('base64'),file=wav('states.wav',task.samples,task.sr),junk=path.join(TMP,'y.mp3');fs.writeFileSync(junk,'not audio');
    const song=p=>p.textContent('.rm-song'),name='#rm-name',box=async p=>`.rm-segment >> nth=${(await rows(p)).findIndex(r=>!/尚未/.test(r.note))} >> input >> nth=1`,grow=async(p,n)=>{const a=await p.evaluate(()=>records);const v=await until(p,async()=>await p.evaluate(()=>records)>=a+n,20000);if(!v)ok('estimates keep coming',false);return v};
    const ext=async(src='分頁音訊跟拍',first)=>{const p=await open({mode:'ext',pcm,sr:c.sr});await spy(p);if(first)await first(p);else await p.click('[data-tab=map]');await p.click('[data-mode=smart]');await p.click('text='+src);return p};
    const heard=p=>until(p,async()=>(await rows(p)).some(r=>!/尚未/.test(r.note)&&Math.abs(r.bpm-100)<2),20000);
    await Promise.all([
      (async()=>{ // edit and save while following YouTube
        const p=await open({mode:'ok',pcm,sr:c.sr});await spy(p);await p.click('[data-tab=sync]');await p.fill('#q','https://www.youtube.com/watch?v=abcdefghijk');await p.click('#go');await p.waitForTimeout(400);await p.evaluate(()=>PL.playVideo());await p.click('[data-tab=map]');await p.click('[data-mode=smart]');await p.click('text=分頁音訊跟拍');
        ok('editing: first tempo heard',await heard(p));const bpmBox=await box(p);await p.focus(bpmBox);await p.fill(bpmBox,'88');await grow(p,2);
        ok('typing survives live updates',await p.inputValue(bpmBox)==='88'&&await p.evaluate(()=>document.activeElement.value==='88'));await p.press(bpmBox,'Tab');await p.waitForTimeout(300);let r=await rows(p);ok('correction applied to the newest timeline',r.filter(x=>x.bpm===88&&/手動修正/.test(x.note)).length===1&&r.at(-1).start>=await p.evaluate(()=>lastMap.sections.at(-1).start)-.1,show(r));
        await p.fill(name,'我的跟拍');await grow(p,2);ok('name survives live updates',await p.inputValue(name)==='我的跟拍');await p.click('button:text-is("儲存到本機")');await grow(p,1);ok('name still there after saving',await p.inputValue(name)==='我的跟拍');await p.click('button:text-is("儲存到本機")');
        const saved=()=>p.$$eval('#rm-saved option',l=>l.filter(o=>o.value).length);ok('saving again updates the same copy',await saved()===1,'copies '+await saved());
        const sum=()=>p.textContent('.rm-summary'),clean=await sum();await p.focus(bpmBox);await grow(p,1);const held=await sum();await p.locator(bpmBox).blur();await p.waitForTimeout(200);ok('focus and leave without editing: newer data is marked unsaved',!/未儲存/.test(clean+held)&&/未儲存/.test(await sum()),await sum());
        await until(p,async()=>/手動修正的 88/.test(await status(p)),9000);ok('correction leads the main screen',/^88 /.test(await settings(p)),await settings(p)+' / '+await status(p));
        await p.click('text=停止跟拍');await p.click('button:text-is("儲存到本機")');const was=await rows(p);await p.reload();await p.waitForTimeout(400);if(!await p.isVisible('#rm-saved'))await p.click('[data-tab=map]');await p.selectOption('#rm-saved',{index:1});await p.click('.rm-saves button:text-is("載入")');await p.waitForTimeout(200);r=await rows(p);
        ok('saved, page reopened, loaded: same sections and marks',JSON.stringify(r)===JSON.stringify(was)&&r.some(x=>x.bpm===88&&/手動修正/.test(x.note)),r.map(x=>x.bpm+' '+x.note).join(' | '));ok('no page errors',!p.errors.length,p.errors.join())})(),
      (async()=>{ // file loaded first, then outside music through the microphone
        const p=await ext('麥克風跟拍',async p=>{await p.setInputFiles('#file',file);await until(p,async()=>(await rows(p)).length===3)});
        ok('file > microphone: outside music gets its own timeline',await heard(p)&&/即時聆聽/.test(await song(p)),await song(p)+' '+show(await rows(p)));await grow(p,2);
        const seen=await p.evaluate(()=>lastMap.observed);ok('its clock runs',seen.length===1&&seen[0][1]>12,JSON.stringify(seen));
        const bpmBox=await box(p);await p.fill(bpmBox,'90');await p.press(bpmBox,'Tab');await until(p,async()=>/手動修正的 90/.test(await status(p)),12000);ok('correction wins for outside music too',/^90 /.test(await settings(p)),await settings(p)+' / '+await status(p));await grow(p,2);ok('and keeps going with the music',/^90 /.test(await settings(p))&&(await rows(p)).filter(x=>/手動/.test(x.note)).length===1,show(await rows(p)));
        await p.click('.rm-timeline button:text-is("播放／暫停")');await p.waitForTimeout(900);const r=await rows(p);ok('playing the file: capture released, its own timeline is back',!await p.evaluate(()=>RhythmLive.active)&&await p.evaluate(()=>stopped>0)&&r.length===3&&Math.abs(r[0].bpm-96)<1,show(r)+' '+await song(p));
        await p.click('.rm-timeline button:text-is("播放／暫停")');ok('no page errors',!p.errors.length,p.errors.join())})(),
      (async()=>{ // sound drops out and comes back
        const p=await ext();ok('before the dropout',await heard(p));await p.evaluate(()=>cut(true));await p.waitForTimeout(14000);const n=await p.evaluate(()=>lastMap.observed.at(-1)[1]);await p.evaluate(()=>cut(false));await until(p,async()=>await p.evaluate(()=>lastMap.observed.length)>1,20000);
        const o=await p.evaluate(()=>lastMap.observed),r=await rows(p);ok('dropout: the silent stretch is not heard',o.length===2&&o[1][0]-o[0][1]>6&&r.some(x=>/尚未/.test(x.note)),JSON.stringify(o)+' '+r.map(x=>x.note.slice(0,4)).join(' | '));ok('still 100 afterwards',/^100 /.test(await settings(p)),await settings(p));
        // following > file
        await p.setInputFiles('#file',file);await until(p,async()=>(await rows(p)).some(x=>Math.abs(x.bpm-132)<1));ok('following > file: capture released',await p.evaluate(()=>stopped>0&&!RhythmLive.active));ok('no page errors',!p.errors.length,n+p.errors.join())})(),
      (async()=>{ // cancel while decoding, failures after a good file
        const p=await open(),before=await settings(p);await p.evaluate(()=>{const O=OfflineAudioContext.prototype,d=O.decodeAudioData;window.decoded=0;window.slow=1500;O.decodeAudioData=function(b){return d.call(this,b).then(a=>new Promise(r=>setTimeout(()=>{window.decoded++;r(a)},window.slow)))}});
        await p.setInputFiles('#file',file);await until(p,()=>p.isVisible('.rm-progress button'));await p.waitForTimeout(300);await p.click('.rm-progress button');await p.waitForTimeout(200);ok('cancel while decoding takes effect at once',/已取消/.test(await say(p))&&!await p.isVisible('.rm-progress button')&&await p.isEnabled('#pick'),await say(p));
        await until(p,()=>p.evaluate(()=>decoded===1));await p.waitForTimeout(1500);ok('late decode is thrown away',!(await rows(p)).length&&await settings(p)===before,await settings(p));
        await p.evaluate(()=>slow=0);await p.setInputFiles('#file',file);ok('analysing again works',await until(p,async()=>(await rows(p)).length===3),show(await rows(p)));const good=[await song(p),show(await rows(p)),await settings(p)].join();
        const same=async()=>[await song(p),show(await rows(p)),await settings(p)].join()===good;
        await p.setInputFiles('#file',junk);await until(p,async()=>/讀不出/.test(await say(p)));ok('unreadable file keeps the previous song',await same(),await song(p));
        await p.evaluate(()=>{RhythmAnalysis.real=RhythmAnalysis.analyzeTrack;RhythmAnalysis.analyzeTrack=async()=>{throw Error('boom')}});const other=wav('other.wav',c.samples,c.sr);await p.setInputFiles('#file',other);await until(p,async()=>/讀不出/.test(await say(p)));ok('analysis failure keeps the previous song',await same(),await song(p));
        await p.evaluate(()=>RhythmAnalysis.analyzeTrack=RhythmAnalysis.real);await p.setInputFiles('#file',other);ok('and the next file works',await until(p,async()=>(await rows(p)).length===1),show(await rows(p)));
        // the key worker hangs: cancel must not wait for it, and it must be stopped
        await p.evaluate(()=>{window.killed=0;const W=Worker;window.Worker=class{constructor(u){this.u=u}postMessage(){}terminate(){window.killed++}};window.realWorker=W});const third=wav('third.wav',build([P(108,'4/4',4,10)]).samples,22050),was=[await song(p),show(await rows(p))].join();
        const reached=p.evaluate(()=>new Promise(r=>{const f=RhythmAnalysis.analyzeTrack;RhythmAnalysis.analyzeTrack=async()=>{RhythmAnalysis.analyzeTrack=f;setTimeout(r,300);return {bpm:108,meter:'4/4',unit:'q',confidence:.9,meterConfidence:.9,anchor:.15,beats:[],sections:[{start:0,end:20,bpm:108,meter:'4/4',unit:'q',anchor:.15,confidence:.9,meterConfidence:.9}]}}}));
        await p.setInputFiles('#file',third);await reached;ok('key analysis still running',await p.isVisible('.rm-progress button'));await p.click('.rm-progress button');await p.waitForTimeout(150);
        ok('cancel while the key worker hangs: free at once, worker stopped, previous song kept',await p.isEnabled('#pick')&&!await p.isVisible('.rm-progress button')&&await p.evaluate(()=>killed===1)&&[await song(p),show(await rows(p))].join()===was,await say(p));
        await p.evaluate(()=>{window.Worker=realWorker});await p.setInputFiles('#file',third);ok('and a new upload works straight away',await until(p,async()=>(await rows(p)).length===1&&Math.abs((await rows(p))[0].bpm-108)<1),show(await rows(p)))})()]);
  },
  async views(){ // what was there before still works, in the basic and the advanced view, desktop and phone size
    const file=wav('views.wav',task.samples,task.sr);
    await Promise.all([['basic','desktop',{}],['adv','desktop',{}],['basic','phone',{viewport:{width:390,height:844},hasTouch:true,isMobile:true}],['adv','phone',{viewport:{width:390,height:844},hasTouch:true,isMobile:true}]].map(async([level,size,o])=>{
      const p=await open(null,o),n=level+' '+size+': ',txt=s=>p.textContent(s);await p.click(`#level [data-l=${level}]`);await p.waitForTimeout(200);
      ok(n+'view shown, scene drawn, nothing sticks out',await p.getAttribute(`#level [data-l=${level}]`,'aria-pressed')==='true'&&await p.evaluate(()=>[...document.querySelectorAll('canvas')].some(c=>c.width>50&&c.getContext('2d')?.getImageData(c.width>>1,c.height>>1,1,1).data[3]>0)&&document.documentElement.scrollWidth<=innerWidth));
      await p.fill('#bpm','90');await p.press('#bpm','Enter');await p.click('#play');await p.waitForTimeout(900);const run=await txt('#play');await p.click('#play');ok(n+'metronome starts and stops at 90',/^90 /.test(await settings(p))&&/停止/.test(run)&&/開始/.test(await txt('#play')),run);
      await p.setInputFiles('#file',file);await until(p,async()=>/^96 4\/4/.test(await settings(p)));ok(n+'song analysed, main screen follows',/^96 4\/4/.test(await settings(p)),await settings(p));
      await p.evaluate(()=>{const s=document.getElementById('seek');s.value=22;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}))});await p.evaluate(()=>document.getElementById('both').click());ok(n+'playing with the song: next section on time',await until(p,async()=>/^132 3\/4/.test(await settings(p)),6000),await settings(p));await p.evaluate(()=>document.getElementById('both').click());
      const other=level==='adv'?'basic':'adv',was=await settings(p);await p.click(`#level [data-l=${other}]`);await p.waitForTimeout(150);ok(n+'switching view keeps the settings',await settings(p)===was,was);
      const look=await p.evaluate(()=>document.body.outerHTML.length>0&&[...document.styleSheets].length);await p.reload();await p.waitForTimeout(400);ok(n+'remembered after reopening',await settings(p)===was&&await p.getAttribute(`#level [data-l=${other}]`,'aria-pressed')==='true'&&look>0,await settings(p));ok(n+'no page errors',!p.errors.length,p.errors.join())}));
  },
  async mic(){ // the browser's own getUserMedia, permission and capture path, fed by Chromium's fake microphone (a WAV file, not a real one)
    const c=build([P(100,'4/4',4,60)],{lead:0}),b=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+wav('mic.wav',c.samples,c.sr)+'%noloop']});
    try{const x=await b.newContext({permissions:['microphone']}),p=watch(await x.newPage()),e=p.errors;await x.route(u=>!u.href.startsWith(URL0)&&/^http/.test(u.href),r=>r.abort());await p.addInitScript(()=>localStorage.metro1=JSON.stringify({bpm:77,meter:'5/4',lv:[3,1,1,2,1],level:'adv',tab:'map',recent:[],realt:false,realw:false}));await p.goto(URL0);await p.waitForTimeout(400);
      await p.click('[data-mode=smart]');await p.click('text=麥克風跟拍');ok('microphone API: tempo and meter',await until(p,async()=>/^100 4\/4/.test(await settings(p)),30000),await settings(p)+' / '+await status(p)+' '+show(await rows(p)));await p.click('text=停止跟拍');ok('microphone released',!await p.evaluate(()=>RhythmLive.active)&&!e.length,e.join())}finally{await b.close()}
  },
  async self(){ // almost nothing: tests/browser-harness.cjs uses it to prove that a failure is reported
    if(INJECT==='nochecks')return;const p=await open(),unwatched=await open();if(INJECT==='pageerror')await unwatched.evaluate(()=>{setTimeout(()=>{throw Error('injected')})});
    if(INJECT==='crash')unwatched.goto('chrome://crash').catch(()=>{});if(INJECT==='throw')throw Error('injected');await p.waitForTimeout(400);ok('page opens',await p.isVisible('#play'))},
  async i18n(){ // four languages: same page, same settings, no text left behind
    const LANGS=['zh-Hant','en','ja','de'],PHONE={viewport:{width:390,height:844},hasTouch:true,isMobile:true},pick=(p,l)=>p.selectOption('#lang',l);
    const left=p=>p.evaluate(()=>{const o=[],H=/\p{Script=Han}/u,skip=e=>!e||e.closest('[translate=no],[data-user],script,style');const w=document.createTreeWalker(document.body,5);for(let n;n=w.nextNode();){if(n.nodeType===3){if(H.test(n.data.replace(/[“„](開始|靜音)[”“]/,''))&&!skip(n.parentElement))o.push(n.data.trim())}else for(const a of ['title','aria-label','placeholder','alt'])if(H.test(n.getAttribute(a)||'')&&!skip(n))o.push(a+': '+n.getAttribute(a))}return o});
    const missing=p=>p.evaluate(()=>[...I18n.missing]),kept=p=>p.evaluate(()=>{const {coins,...s}=JSON.parse(localStorage.metro1);return JSON.stringify(s)});
    const box=p=>p.evaluate(()=>{const r=document.getElementById('lang').getBoundingClientRect();return [r.x,r.y+scrollY].map(Math.round).join()});
    const fits=p=>p.evaluate(()=>{const o=[];if(document.documentElement.scrollWidth>innerWidth)o.push('page '+document.documentElement.scrollWidth);for(const e of document.querySelectorAll('button,label,h1,h2,h3,.hud b,#sky,legend'))if(e.offsetWidth&&getComputedStyle(e).display!=='inline'&&e.scrollWidth>e.clientWidth+2)o.push(e.textContent.trim().slice(0,30));return o});
    await Promise.all([...LANGS.flatMap(l=>[[l,'desktop',{}],[l,'phone',PHONE]]).map(async([l,size,o])=>{
        const p=await open(null,o),n=l+' '+size+': ',at=[],bad=[],old=await kept(p);await pick(p,l);
        for(const lv of ['basic','adv']){await p.click(`#level [data-l=${lv}]`);await p.waitForTimeout(100);at.push(await box(p));bad.push(...await fits(p));if(lv==='basic'){await p.click('#basicLook');bad.push(...await fits(p));await p.click('#basicLookClose')}
          else for(const t of ['sync','look','map','file']){if(await p.getAttribute(`[data-tab=${t}]`,'aria-expanded')!=='true')await p.click(`[data-tab=${t}]`);await p.waitForTimeout(60);bad.push(...await fits(p))}}
        await p.click('#themeBtn');bad.push(...await fits(p));await p.click('#themeClose');
        ok(n+'menu in the same place in both views',at[0]===at[1],at.join(' / '));ok(n+'nothing cut off or too wide',!bad.length,bad.join(' | '));
        const rest=/en|de/.test(l)?await left(p):[],m=await missing(p);ok(n+'everything translated',!rest.length&&!m.length,[...rest,...m].join(' | ').slice(0,300));
        ok(n+'page language and settings',await p.evaluate(()=>document.documentElement.lang)===l&&await kept(p)===old);
        await p.reload();await p.waitForTimeout(400);ok(n+'remembered after reopening',await p.inputValue('#lang')===l&&await p.evaluate(()=>document.documentElement.lang)===l);
        await pick(p,'zh-Hant');ok(n+'back to the original',/^金幣節拍器/.test(await p.title())&&await p.textContent('h1')==='金幣節拍器'&&await p.textContent('#play')==='開始')}),
      (async()=>{const p=await open(null,{locale:'de-DE'});ok('Traditional Chinese first, whatever the browser speaks',await p.inputValue('#lang')==='zh-Hant'&&await p.textContent('h1')==='金幣節拍器')})(),
      (async()=>{ // a translated label must not become the stored value
        const p=await open(),values=()=>p.$$eval('select:not(#lang)',l=>JSON.stringify(l.map(s=>[s.id,[...s.options].map(o=>o.value),s.value]))),first=await values(),same=[],loc=()=>p.evaluate(()=>JSON.parse(localStorage.metro1).loc);
        await p.evaluate(()=>{const o=document.createElement('option');o.textContent='停止';document.getElementById('where').append(o)});const added=await values();for(const l of LANGS){await pick(p,l);await p.waitForTimeout(60);same.push(await values()===added)}
        await pick(p,'en');await p.click('[data-tab=look]');await p.check('#realw');await p.selectOption('#where',{label:'Taipei'});await p.waitForTimeout(150);const kept=await loc();await p.reload();await p.waitForTimeout(400);
        ok('menus keep their values in every language',same.every(Boolean)&&first!==added,same.join());ok('a city chosen in English is stored as before and still selected',kept==='台北'&&await p.inputValue('#where')==='台北'&&await p.$eval('#where',s=>s.selectedOptions[0].textContent)==='Taipei',kept)})(),
      (async()=>{ // names people typed, links and files stay the same in every language; messages follow
        const p=await open();await p.selectOption('#meter','6/8');await p.fill('#bpm','88');await p.press('#bpm','Enter');await p.click('#save');await p.fill('#sname','開始');await p.click('#skeep');await p.click('#sclose');
        await p.click('[data-tab=map]');await p.click('text=載入測試範例');await until(p,async()=>(await rows(p)).length>1);await p.fill('#rm-name','靜音');await p.click('text=儲存到本機');
        const seen=[],links=[],json=[];for(const l of LANGS){await pick(p,l);seen.push(await p.textContent('#recent option:nth-child(2)')+'/'+await p.textContent('#rm-saved option:nth-child(2)'));
          await p.click('#save');await p.fill('#sname','開始');await p.click('#sshare');links.push(await p.inputValue('#slink'));await p.click('#sclose');json.push(await p.evaluate(()=>localStorage.getItem(Object.keys(localStorage).find(k=>/map|timeline/i.test(k)))));
          if(l!=='zh-Hant'){const x=l==='ja'?[]:await left(p),m=await missing(p);ok(l+': analysed song and messages translated',!x.length&&!m.length,[...x,...m].join(' | ').slice(0,300))}}
        ok('names are never translated',seen.every(s=>/^開始/.test(s)&&/\/靜音/.test(s)),seen.join(' | '));ok('share links and saved timelines are identical',new Set(links).size===1&&new Set(json).size===1&&!!json[0],links[0]);
        const q=await open();await q.evaluate(()=>localStorage.setItem('coin-metronome:lang:v1','de'));await q.goto('about:blank');await q.goto(links[0]);await q.waitForSelector('#guse',{state:'visible'});ok('a link from another language opens',await q.textContent('#gname')==='開始'&&/96 BPM, 4\/4/.test(await q.textContent('#gsum'))&&!/\p{Script=Han}/u.test(await q.textContent('#gsum')),await q.textContent('#gsum'));await q.click('#guse');ok('and applies',/^96 4\/4/.test(await settings(q)),await settings(q));
        const junk=path.join(TMP,'i18n.mp3');fs.writeFileSync(junk,'not audio');const err=[];for(const l of ['en','ja','de']){await pick(p,l);await p.setInputFiles('#file',junk);await until(p,async()=>/MP3/.test(await say(p)));err.push(await say(p));await p.setInputFiles('#file',[])}await pick(p,'zh-Hant');err.push(await say(p));
        ok('error message in each language',/No sound/.test(err[0])&&/再生できません/.test(err[1])&&/kein Ton/.test(err[2])&&/讀不出/.test(err[3]),err.join(' | '));
        const asked=[];p.on('dialog',d=>{asked.push(d.message());d.dismiss()});await pick(p,'de');await p.click('text=Zeitleiste leeren');ok('the browser question too',asked.length===1&&/Wirklich leeren/.test(asked[0]),asked.join());
        const r=await rows(p);await p.fill('.rm-segment:nth-child(2) input:nth-of-type(1)',String(r[1].start)).catch(()=>{});await p.focus('#rm-name');await p.fill('#rm-name','Mein 速度');await pick(p,'en');ok('text being typed is left alone',await p.inputValue('#rm-name')==='Mein 速度')})()]);
    await quiet();await (async()=>{ // switching while the metronome runs: not one click moves
        const p=await open();await p.evaluate(()=>{window.hits=[];const s=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(t){hits.push([t,this.context.currentTime]);return s.call(this,t)}});await p.selectOption('#tone','beep');await p.selectOption('#meter','4/4');await p.fill('#bpm','150');await p.press('#bpm','Enter');
        const old=await kept(p);await p.click('#play');for(let i=0;i<12;i++){await p.waitForTimeout(350);await pick(p,LANGS[(i+1)%4])}
        const h=await p.evaluate(()=>hits),d=h.slice(1).map((x,i)=>x[0]-h[i][0]),off=Math.max(...d.map(x=>Math.abs(x-.4)));ok('12 switches while playing: every click on time',h.length>9&&off<1e-6&&h.every(x=>x[0]>=x[1]),h.length+' clicks, largest error '+(off*1e3).toFixed(4)+' ms');
        await pick(p,'en');ok('still playing, same settings',await p.textContent('#play')==='Stop'&&await kept(p)===old,await p.textContent('#play'));await p.click('#play')})();
  },
  async eggs(){ // scenery surprises: on the first beat, every kind draws, and the clicks never notice
    const start=async(o={},c={})=>{const p=await open(null,c);await p.evaluate(o=>localStorage.metro1=JSON.stringify({bpm:120,meter:'4/4',lv:[3,1,2,1],unit:'q',sub:1,tone:'beep',level:'basic',realt:false,realw:false,recent:[],...o}),o);
      await p.addInitScript(()=>{window.hits=[];window.work=[];const s=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(t){hits.push([t,this.context.currentTime]);return s.call(this,t)};const r=requestAnimationFrame;window.requestAnimationFrame=f=>r(t=>{const a=performance.now();f(t);work.push(performance.now()-a)})});await p.reload();await p.waitForTimeout(400);await p.evaluate(()=>CoinEggs.log=[]);return p};
    const grid=async(p,step)=>{const h=await p.evaluate(()=>hits),d=h.slice(1).map((x,i)=>Math.abs(x[0]-h[i][0]-step));return{n:h.length,err:Math.max(...d)*1e3,late:h.filter(x=>x[0]<x[1]).length}};
    // pressing start on a machine that is busy for a moment: beat one waits, and beat two keeps its distance
    {const p=await start({bpm:120,egg:'off'});await p.click('#play');await p.waitForTimeout(600);await p.click('#play');await p.waitForTimeout(150);await p.evaluate(()=>{hits.length=0;const b=document.getElementById('play'),o=new MutationObserver(()=>{o.disconnect();const t=performance.now();while(performance.now()-t<260);});o.observe(b,{childList:true,characterData:true,subtree:true})});await p.click('#play');await p.waitForTimeout(2500);const g=await grid(p,.5);ok('start while the page is busy: no late first beat',g.n>=3&&g.err<1e-6&&!g.late,JSON.stringify(g));await p.context().close()}
    // the real rule, no help: dice always say yes, so it must come at the first 4-bar line after 30 s
    const natural=(async()=>{const p=await start({bpm:200,egg:'mid'});await p.evaluate(()=>CoinEggs.random=()=>0);await p.click('#play');await until(p,()=>p.evaluate(()=>CoinEggs.log.length>0),45000);const {e,t}=await p.evaluate(()=>({e:CoinEggs.log[0],t:hits[0][0]}));ok('by itself: first 8-bar and 30 s rule met on bar 28',!!e&&Math.abs((e.t-t)/1.2-28)<1e-6,e?((e.t-t)/1.2)+' bars':'none')})();
    await Promise.all([
      (async()=>{const p=await start();ok('low by default, also for settings saved before',await p.getAttribute('#egg [data-v=low]','aria-pressed')==='true');
        for(const v of ['off','mid']){await p.click('#basicLook');await p.click(`#egg [data-v=${v}]`);await p.click('#basicLookClose');await p.reload();await p.waitForTimeout(300);ok(v+' is remembered',await p.getAttribute(`#egg [data-v=${v}]`,'aria-pressed')==='true'&&await p.evaluate(()=>CoinEggs.level)===v)}
        const calm=await start({},{reducedMotion:'reduce'});ok('reduced motion: says so, stays off',/減少動態/.test(await calm.textContent('#eggnote')))})(),
      ...[[40,'4/4',[3,1,2,1],'q',1.5],[80,'6/8',[3,1,1,2,1,1],'dq',.25],[120,'3/4',[3,1,1],'q',.5],[200,'4/4',[3,1,2,1],'q',.3]].map(async([bpm,meter,lv,unit,step])=>{
        const p=await start({bpm,meter,lv,unit,egg:'mid'}),n=bpm+' '+meter+': ';await p.click('#play');await until(p,()=>p.evaluate(n=>hits.length>n,lv.length*(bpm===40?1:3)),15000);await p.evaluate(()=>CoinEggs.force('greet'));await until(p,()=>p.evaluate(()=>CoinEggs.log.length>0),9000);await p.waitForTimeout(bpm===40?1700:900);
        const {log,h}=await p.evaluate(()=>({log:CoinEggs.log,h:hits})),e=log[0],i=h.findIndex(x=>Math.abs(x[0]-e.t)<1e-9),g=await grid(p,step);ok(n+'begins exactly on the sounding first beat',e.cell===0&&i>=lv.length&&i%lv.length===0,JSON.stringify(e));ok(n+'clicks unchanged',g.n>lv.length&&g.err<1e-6&&!g.late,JSON.stringify(g));
        await p.click('#play');ok(n+'gone when stopped',await p.evaluate(()=>CoinEggs.egg===null));await p.click('#play');await p.waitForTimeout(1200);ok(n+'not made up for after the pause',await p.evaluate(()=>CoinEggs.log.length)===1)})]);
    // every kind in its own scenery, one after the other
    const KINDS=await (async()=>{const p=await open();return p.evaluate(()=>Object.keys(SceneEggs.KINDS))})(),where={forest:['butterfly','squirrel','leaves','spirit','rabbit'],town:['passer','stray','pigeons','star'],river:['ducks','dragonfly','lantern','greet','dance','treasure','pet']},night=['spirit','star','lantern','rabbit'];
    ok('every kind is looked at',Object.values(where).flat().sort().join()===[...KINDS].sort().join());
    await Promise.all([natural,...Object.entries(where).map(async([place,list])=>{const p=await start({bpm:200,place,time:'day'});const drawn=[];
        for(const k of list){await p.evaluate(({k,n})=>{document.querySelector(`#time [data-v=${n?'night':'day'}]`).click();window.paints=0;const d=SceneEggs.draw;if(!window.spied){window.spied=1;SceneEggs.draw=(l,g,s,e)=>{if(s.egg?.kind===window.want){const f=g.drawImage,r=g.fillRect;let n=0;g.drawImage=function(...a){n++;return f.apply(this,a)};g.fillRect=function(...a){n++;return r.apply(this,a)};try{d(l,g,s,e)}finally{delete g.drawImage;delete g.fillRect}window.paints+=n}else d(l,g,s,e)}}window.want=k;CoinEggs.stop();CoinEggs.force(k)},{k,n:night.includes(k)});
          if(await p.textContent('#play')==='開始')await p.click('#play');await until(p,()=>p.evaluate(()=>CoinEggs.egg?.kind===want),6000);await p.waitForTimeout(1500);drawn.push([k,await p.evaluate(()=>paints)])}
        ok(place+': all of them are painted',drawn.every(x=>x[1]>0),drawn.join(' '))})]);
    // the same twelve seconds with none and with one after the other, 13 clicks a second; one at a time so they do not slow each other
    await quiet();const cost=[];for(const on of [false,true]){await quiet();const p=await start({bpm:200,sub:4,place:'town',egg:on?'mid':'off'});if(on)await p.evaluate(()=>{const l=['passer','stray','pigeons','dance','treasure'];let i=0;setInterval(()=>{if(!CoinEggs.egg)CoinEggs.force(l[i++%5])},400)});await p.click('#play');await p.waitForTimeout(12000);const w=await p.evaluate(()=>work.slice(30).sort((a,b)=>a-b)),g=await grid(p,.075);cost.push({...g,eggs:await p.evaluate(()=>CoinEggs.log.length),frames:w.length,mid:w[w.length>>1],p95:w[Math.floor(w.length*.95)]})}
    const f=c=>`${c.n} clicks, error ${c.err.toFixed(6)} ms, late ${c.late}, ${c.eggs} surprises, ${c.frames} frames, ${c.mid.toFixed(1)}/${c.p95.toFixed(1)} ms per frame`;
    ok('off: exact',cost[0].err<1e-6&&!cost[0].late&&!cost[0].eggs,f(cost[0]));ok('on without a break: just as exact',cost[1].err<1e-6&&!cost[1].late&&cost[1].eggs>=4&&Math.abs(cost[1].n-cost[0].n)<=4,f(cost[1]));ok('and the picture stays as fast',cost[1].mid<=cost[0].mid*1.5+1&&cost[1].frames>cost[0].frames*.8);
  }};
  // an unknown name, a group without a single check, or an error on ANY page is a failure
  if(only&&!Object.hasOwn(T,only)){console.error('unknown group '+only+'; use '+Object.keys(T).join(' | '));bad++}
  try{for(const k of Object.keys(T))if(!only||only===k){const before=checks;await T[k]();if(checks===before)ok(k+' ran no checks',false)}}catch(e){bad++;console.error(e)}
  finally{const e=pages.flatMap(p=>p.errors);ok(`no errors on any of ${pages.length} pages`,!e.length&&(pages.length>0||!only||!Object.hasOwn(T,only)),e.join(' | '));await browser.close();server.close();fs.rmSync(TMP,{recursive:true,force:true})}
  if(!checks)bad++;
  console.log(bad?bad+' failed':'all passed');process.exitCode=bad?1:0;
})().catch(e=>{console.error(e);process.exit(1)});
