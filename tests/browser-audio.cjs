/* End-to-end checks in real Chromium: upload path and smart-follow.   node tests/browser-audio.cjs [upload|errors|live|follow]
   Needs playwright; ffmpeg is optional (MP3/M4A). The YouTube player and the shared tab are stand-ins that play
   original synthesized pulses: this does NOT prove anything about the real YouTube site. */
'use strict';
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {build,P}=require('./rhythm-synth.cjs'),ROOT=path.resolve(__dirname,'..'),TMP=fs.mkdtempSync(path.join(os.tmpdir(),'metro-'));
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2'};
const server=http.createServer((q,s)=>{const f=path.join(ROOT,path.normalize(decodeURIComponent(new URL(q.url,'http://x').pathname)).replace(/\/$/,'/index.html'));if(!f.startsWith(ROOT)||!fs.existsSync(f))return s.writeHead(404).end();s.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'}).end(fs.readFileSync(f))});
let bad=0;const ok=(name,v,info='')=>{if(!v)bad++;console.log((v?'ok   ':'FAIL ')+name+(info?'  '+info:''))};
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
    if(mode!=='silent'&&mode!=='late'){const raw=Uint8Array.from(atob(pcm),q=>q.charCodeAt(0)),x=new Int16Array(raw.buffer),b=c.createBuffer(1,x.length,sr),y=b.getChannelData(0);for(let i=0;i<x.length;i++)y[i]=x[i]/32768;let n;
      window.tabSound=p=>{try{n?.stop()}catch{}n=null;if(!p.on)return;n=c.createBufferSource();n.buffer=b;n.playbackRate.value=p.r;n.connect(d);const at=p.getCurrentTime();if(at<b.duration)n.start(0,at)};if(window.PL)window.tabSound(window.PL)}
    return mark(d.stream)};
  navigator.mediaDevices.getDisplayMedia=grab;navigator.mediaDevices.getUserMedia=grab};
(async()=>{
  await new Promise(r=>server.listen(0,r));const URL0='http://localhost:'+server.address().port+'/',browser=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']}),only=process.argv[2];
  const open=async(live,o={})=>{const c=await browser.newContext({viewport:{width:1280,height:900},...o}),p=await c.newPage();p.errors=[];p.on('pageerror',e=>p.errors.push(e.message));
    await c.route(u=>!u.href.startsWith(URL0)&&/^http/.test(u.href),r=>/youtube\.com/.test(r.request().url())?r.fulfill({contentType:'text/javascript',body:player}):r.abort());
    await p.addInitScript(()=>{localStorage.metro1||(localStorage.metro1=JSON.stringify({bpm:77,meter:'5/4',lv:[3,1,1,2,1],level:'adv',tab:'file',recent:[],realt:false,realw:false}))});
    if(live)await p.addInitScript(tab,live);await p.goto(URL0);await p.waitForTimeout(300);return p};
  const rows=p=>p.$$eval('.rm-segment',l=>l.map(r=>{const v=[...r.querySelectorAll('input,select')].map(i=>i.value);return{start:+v[0],bpm:+v[1],meter:v[2],unit:v[3],anchor:+v[4],note:r.querySelector('.rm-quality').textContent}}));
  const show=l=>l.map(r=>`${r.start.toFixed(2)}s ${r.bpm} ${r.meter}`).join(' | ');
  const settings=p=>p.evaluate(()=>[Math.round(document.getElementById('bpm').value||document.getElementById('bpm').textContent),document.getElementById('meter').value].join(' '));
  const status=p=>p.textContent('.rm-live-status'),say=p=>p.textContent('#status');
  const until=async(p,f,ms=20000)=>{const t=Date.now();while(Date.now()-t<ms){if(await f())return true;await p.waitForTimeout(150)}return false};
  const task=build(TASK),T={
  async upload(){
    const files={WAV:wav('task.wav',task.samples,task.sr)};
    try{for(const [k,e,a] of [['MP3','mp3',['-c:a','libmp3lame','-b:a','128k']],['M4A','m4a',['-c:a','aac','-b:a','128k']]]){files[k]=path.join(TMP,'task.'+e);execFileSync('ffmpeg',['-loglevel','error','-y','-i',files.WAV,...a,files[k]])}}catch{console.log('skip  MP3/M4A: no ffmpeg')}
    await Promise.all(Object.entries(files).map(async([k,f])=>{const p=await open();await p.setInputFiles('#file',f);await until(p,async()=>(await rows(p)).length||/讀不出/.test(await say(p)));const r=await rows(p);
      if(!r.length)return console.log('skip  '+k+': this browser cannot decode it -> '+await say(p));
      ok('upload '+k,r.length===3&&r.every((x,i)=>Math.abs(x.bpm-[96,132,84][i])<1&&x.meter===['4/4','3/4','6/8'][i]&&(!i||Math.abs(x.start-task.truth[i].start)<.12))&&r[2].unit==='dq',show(r));ok(k+' no page errors',!p.errors.length,p.errors.join())}));
  },
  async errors(){
    const p=await open(),before=await settings(p),junk=path.join(TMP,'x.mp3');fs.writeFileSync(junk,'not audio');
    await p.setInputFiles('#file',junk);await until(p,async()=>/讀不出/.test(await say(p)));ok('unreadable file: message, settings kept',/讀不出/.test(await say(p))&&await settings(p)===before,await say(p));
    const mute=wav('silent.wav',new Float32Array(8000*20),8000);await p.setInputFiles('#file',mute);await until(p,async()=>(await rows(p)).length);const q=(await rows(p))[0];ok('silent file: low confidence shown',/需核對/.test(q.note),q.note+' / '+await say(p));
    const c=await open(),long=build([P(120,'4/4',4,600)],{sr:11025}),lf=wav('long.wav',long.samples,11025);await c.evaluate(()=>0);await c.setInputFiles('#file',lf);
    ok('cancel appears',await until(c,()=>c.isVisible('.rm-progress button')));await until(c,async()=>/逐段/.test(await c.textContent('.rm-progress p')));await c.click('.rm-progress button');await c.waitForTimeout(400);
    ok('cancel: settings kept, no timeline',await settings(c)===before&&!(await rows(c)).length&&/已取消/.test(await say(c)),await settings(c)+' / '+await say(c));
    const t0=Date.now();await c.setInputFiles('#file',lf);await until(c,async()=>(await rows(c)).length,40000);ok('retry after cancel, 20 min file',(await rows(c)).length===1,Date.now()-t0+'ms '+show(await rows(c)));
    const h=await open(),huge=wav('huge.wav',new Float32Array(3000*60*61),3000);await h.setInputFiles('#file',huge);await until(h,async()=>/太長/.test(await say(h)));ok('61 min file refused before decoding',/60 分鐘/.test(await say(h))&&await settings(h)===before,await say(h));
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
    const begin=async()=>{const p=await open({mode:'ok',pcm,sr:c.sr});await p.click('[data-tab=sync]');await p.fill('#q','https://www.youtube.com/watch?v=abcdefghijk');await p.click('#go');await p.waitForTimeout(400);await p.evaluate(()=>PL.playVideo());await p.click('[data-tab=map]');await p.click('[data-mode=smart]');await p.click('text=分頁音訊跟拍');return p};
    const heard=async(p,bpm,ms=16000)=>until(p,async()=>(await rows(p)).some(r=>!/尚未聆聽/.test(r.note)&&Math.abs(r.bpm-bpm)<2),ms);
    await Promise.all([
      (async()=>{const p=await begin();ok('first tempo heard',await heard(p,100),show(await rows(p)));let r=await rows(p);ok('rest of the video marked as not heard',r.length>=2&&/尚未聆聽/.test(r.at(-1).note),r.map(x=>x.note).join(' | '));
        await until(p,async()=>/^100 4\/4/.test(await settings(p)),9000);ok('main tempo and meter follow',/^100 4\/4/.test(await settings(p)),await settings(p));
        await p.evaluate(()=>PL.seekTo(80));ok('after a jump: second tempo',await heard(p,140),show(await rows(p)));r=await rows(p);const h=r.filter(x=>!/尚未/.test(x.note));ok('first part untouched, gap not heard',h.length===2&&Math.abs(h[0].bpm-100)<2&&h[0].meter==='4/4'&&/尚未聆聽/.test(r[r.indexOf(h[0])+1].note),r.map(x=>x.start+' '+x.bpm+' '+x.note.slice(0,4)).join(' | '));const late=r.find(x=>Math.abs(x.bpm-140)<2&&!/尚未/.test(x.note));
        await p.evaluate(()=>PL.seekTo(20));await p.waitForTimeout(12500);r=await rows(p);ok('jumping back leaves the later part alone',r.some(x=>Math.abs(x.start-late.start)<.05&&Math.abs(x.bpm-late.bpm)<.05)&&r.filter(x=>x.start<30&&!/尚未/.test(x.note)).every(x=>Math.abs(x.bpm-100)<2&&x.meter==='4/4'),show(r));ok('no page errors',!p.errors.length,p.errors.join())})(),
      (async()=>{const p=await begin();await heard(p,100);await p.evaluate(()=>PL.pauseVideo());const n=show(await rows(p));await p.waitForTimeout(5000);ok('paused: nothing is recorded',show(await rows(p))===n&&await p.evaluate(()=>RhythmLive.active));await p.evaluate(()=>PL.playVideo());await p.waitForTimeout(12500);ok('resumed: still 100',/^100 /.test(await settings(p)),await settings(p)+' / '+show(await rows(p)));
        await p.evaluate(()=>PL.end());await p.waitForTimeout(600);await p.evaluate(()=>{PL.v=0;PL.playVideo()});await p.waitForTimeout(500);ok('ended and replayed: listening restarts',/重新聆聽|秒|等待/.test(await status(p)),await status(p));await p.click('text=停止跟拍');await p.waitForTimeout(200);ok('stop keeps the timeline, releases capture',(await rows(p)).length>0&&await p.evaluate(()=>stopped>0))})(),
      (async()=>{const p=await begin();await p.evaluate(()=>PL.setPlaybackRate(.75));ok('0.75x speed: timeline keeps the real tempo',await heard(p,100,20000),show(await rows(p)));ok('no page errors',!p.errors.length,p.errors.join())})(),
      (async()=>{const p=await begin();await p.evaluate(()=>PL.seekTo(46));await p.waitForTimeout(31000);const r=(await rows(p)).filter(x=>!/尚未/.test(x.note));ok('tempo and meter change while playing',r.length>=2&&Math.abs(r[0].bpm-100)<2&&Math.abs(r.at(-1).bpm-140)<3&&r.at(-1).meter==='3/4',show(r)+'  true change 60s; now '+await settings(p))})()]);
  }};
  try{for(const k of Object.keys(T))if(!only||only===k)await T[k]()}finally{await browser.close();server.close();fs.rmSync(TMP,{recursive:true,force:true})}
  console.log(bad?bad+' failed':'all passed');process.exitCode=bad?1:0;
})().catch(e=>{console.error(e);process.exit(1)});
