/* Local timeline editor for the Coin Metronome. Audio is never included in saved maps. */
(function (global) {
'use strict';
const MODES=['fixed','smart','sections'];
const UNIT_LABELS={w:'全音符',h:'二分音符',q:'四分音符',dq:'附點四分音符',e:'八分音符',s:'十六分音符',t:'三十二分音符',dh:'附點二分音符',de:'附點八分音符'};
const MODE_DESC={
 fixed:'以目前設定的固定速度與拍號播放。',
 smart:'音檔依分析出的拍點跟拍；YouTube／外部音樂可即時聽音並更新速度。',
 sections:'播放時依各段的速度與拍號自動切換；可編輯段落及第一拍位置。'
};
const STORE='coin-metronome-phase2-maps-v1', FORMAT='coin-metronome-rhythm-map', MAX_MAPS=30, MAX_ROWS=5000;
const hasOwn=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const valueNum=(v)=>typeof v==='number'?v:(typeof v==='string'&&v.trim()!==''?Number(v):NaN);
const validNum=v=>Number.isFinite(valueNum(v));
const clamp=(v,min,max)=>Math.max(min,Math.min(max,valueNum(v)));
const bpmOK=v=>validNum(v)&&valueNum(v)>=20&&valueNum(v)<=300;
const meterOK=m=>typeof m==='string'&&(m==='free'||/^([1-9]|1[0-6])\/(2|4|8|16|32)$/.test(m));
const unitOK=u=>typeof u==='string'&&hasOwn(UNIT_LABELS,u);
const fmt=(n,frac=false)=>{
 if(!Number.isFinite(n)||n<0)return '—';
 const t=frac?Math.round(n*10):Math.floor(n);
 const s=frac?Math.floor(t/10):t, f=frac?'.'+(t%10):'';
 const m=Math.floor(s/60),h=Math.floor(m/60);
 return (h?String(h)+':'+String(m%60).padStart(2,'0'):String(m).padStart(2,'0'))+':'+String(s%60).padStart(2,'0')+f;
};
const round=v=>Math.round(v*100)/100;
const clone=o=>o==null?null:JSON.parse(JSON.stringify(o));
const tr=s=>global.I18n?.t(s)??s,
 fillName=(i,s)=>global.I18n?.fill?global.I18n.fill(i,s):i.value=s||'',typedName=i=>global.I18n?.typed?global.I18n.typed(i):i.value.trim(),
 plain=s=>global.I18n?.plain?global.I18n.plain(s):s,marked=s=>!!global.I18n?.marked?.(s),titleOf=x=>global.I18n?.mark?global.I18n.mark(x.name||'',!!x.own):x.name||''; // own: a person chose this name (i18n.js)
const text=(tag,s,klass)=>{const x=document.createElement(tag);if(klass)x.className=klass;if(s!==undefined)x.textContent=s;return x};
const el=(tag,attrs={},s)=>{const x=text(tag,s);for(const [k,v]of Object.entries(attrs)){if(v!==undefined&&v!==null)x.setAttribute(k,String(v))}return x};
const button=(label,klass,fn)=>{const b=text('button',label,klass);b.type='button';if(fn)b.addEventListener('click',fn);return b};
const NAME=260; // the same as for remembered songs and links (index.html)
function contextOf(c={},duration){
 const type=['file','youtube','manual','demo'].includes(c.type||c.source)?c.type||c.source:'manual';
 return {type,source:type,name:typeof c.name==='string'?plain(c.name).slice(0,NAME):'',...(c.own||marked(c.name)?{own:true}:{}),...(typeof c.id==='string'?{id:c.id.slice(0,512)}:{}),...(validNum(c.duration)&&valueNum(c.duration)>0?{duration:valueNum(c.duration)}:validNum(duration)&&valueNum(duration)>0?{duration:valueNum(duration)}:{})};
}
function timesOf(a,duration){
 if(!Array.isArray(a)&&!ArrayBuffer.isView(a))return [];
 const res=[];let p=-Infinity;
 for(const t of a){const n=valueNum(t);if(Number.isFinite(n)&&n>=0&&n<=duration+0.25&&n>p){res.push(n);p=n}}
 return res;
}
function normalizeMap(raw,c={}){
 if(!raw||typeof raw!=='object'||!Array.isArray(raw.sections)||raw.sections.length<1||raw.sections.length>MAX_ROWS)throw Error('時間軸須包含 1–'+MAX_ROWS+' 個有效段落。');
 const d=valueNum(raw.duration??c.duration??raw.sections[raw.sections.length-1]?.end);
 if(!Number.isFinite(d)||d<=0||d>86400*7)throw Error('音樂長度不正確。');
 const sections=raw.sections.map(s=>{
  if(!s||typeof s!=='object'||!validNum(s.start)||valueNum(s.start)<0||valueNum(s.start)>=d||!bpmOK(s.bpm)||!meterOK(s.meter)||!unitOK(s.unit))throw Error('段落有無效時間、BPM、拍號或主拍單位。');
  const start=valueNum(s.start);
  const a=valueNum(s.anchor);
  const confidence=validNum(s.confidence)?clamp(s.confidence,0,1):null;
  const meterConfidence=validNum(s.meterConfidence)?clamp(s.meterConfidence,0,1):null;
  return {start,end:validNum(s.end)?valueNum(s.end):d,bpm:round(valueNum(s.bpm)),meter:s.meter,unit:s.meter==='free'?'q':s.unit,anchor:Number.isFinite(a)&&a>=-10&&a<=d+1?a:start,confidence,meterConfidence,...(s.manual?{manual:true}:s.unheard?{unheard:true}:s.silent?{silent:true,...(s.hush?{hush:true}:{})}:{...(s.live?{live:true}:{}),...(s.guess?{guess:true}:{}),...(bpmOK(s.alt)?{alt:round(valueNum(s.alt))}:{})}),...(Array.isArray(s.beats)||ArrayBuffer.isView(s.beats)?{beats:timesOf(s.beats,d)}:{})};
 }).sort((a,b)=>a.start-b.start);
 // Cover the initial silence without losing the detected first downbeat anchor.
 if(sections[0].start>0)sections[0].start=0;
 for(let i=1;i<sections.length;i++)if(sections[i].start-sections[i-1].start<.005)throw Error('段落起點重複，請調整後再試。');
 sections.forEach((s,i)=>{s.end=i+1<sections.length?sections[i+1].start:d});
 const first=sections[0];
 return {duration:d,sections,...(raw.live?{live:true}:{}),...(Array.isArray(raw.observed)?{observed:raw.observed.filter(o=>Array.isArray(o)&&validNum(o[0])&&validNum(o[1])&&valueNum(o[1])>valueNum(o[0])).slice(0,MAX_ROWS).map(o=>[clamp(o[0],0,d),clamp(o[1],0,d)])}:{}),bpm:bpmOK(raw.bpm)?round(valueNum(raw.bpm)):first.bpm,meter:meterOK(raw.meter)?raw.meter:first.meter,unit:unitOK(raw.unit)?raw.unit:first.unit,...(validNum(raw.key)?{key:valueNum(raw.key)}:{}),confidence:validNum(raw.confidence)?clamp(raw.confidence,0,1):null,meterConfidence:validNum(raw.meterConfidence)?clamp(raw.meterConfidence,0,1):null,anchor:validNum(raw.anchor)?valueNum(raw.anchor):first.anchor,beats:timesOf(raw.beats,d)};
}
const confidenceText=c=>c==null?'未知':c>=.68?'較高':c>=.55?'中等':'需核對';
function mount(options={}){
 const host=options.element||document.getElementById('map-ui');
 if(!host)throw Error('RhythmMapUI: 找不到 #map-ui');
 if(host._rhythmMapController)return host._rhythmMapController;
 host.classList.add('rm-root');
 host.replaceChildren();
 let map=null,context=contextOf({}),mode='fixed',position=0,lastPositionKey='',live={active:false,starting:false,muted:true,status:''},progress=null,page=0,savedCache=[],activeRow=-1,dirty=false,currentSaveId=null;
 const PAGE=36;
 // Analysis selector.
 const selector=text('section',undefined,'rm-box rm-mode');
 selector.append(text('h2','分析模式'));
 const modeGroup=el('div',{class:'rm-mode-buttons',role:'group','aria-label':'分析模式'});
 const modeButtons={};
 for(const [m,l]of [['fixed','固定節拍'],['smart','智慧跟拍'],['sections','樂曲段落']]){
  const b=button(l,'',()=>setMode(m,{notify:true}));
  b.dataset.mode=m;b.setAttribute('aria-pressed','false');
  modeGroup.append(b);modeButtons[m]=b;
 }
 const modeDesc=text('p','','small rm-mode-desc');selector.append(modeGroup,modeDesc);
 const livebox=text('div',undefined,'rm-live');
 const liveTitle=text('h3','即時跟拍');
 const liveButtons=text('div',undefined,'rm-pair-buttons');
 const liveTab=button('分頁音訊跟拍','y',()=>startLive('tab'));
 const liveMic=button('麥克風跟拍','',()=>startLive('mic'));
 liveButtons.append(liveTab,liveMic);
 const liveStop=button('停止跟拍','r',()=>options.onLiveStop?.());liveStop.hidden=true;
 const liveStatus=el('p',{class:'small rm-live-status',role:'status','aria-live':'polite'},'');
 const muteWrap=text('label',undefined,'sw rm-mute');
 const mute=el('input',{type:'checkbox',checked:'checked',id:'rm-mute'});
 mute.checked=true;
 mute.addEventListener('change',()=>{live.muted=mute.checked;options.onLiveMute?.(mute.checked)});
 muteWrap.append(mute,document.createTextNode('偵測時節拍器靜音'));
 const liveHint=text('p','選擇播放音樂的分頁並分享音訊，或使用麥克風。瀏覽器可能需要授權；同分頁靜音可避免自己的節拍聲干擾分析。','small');
 livebox.append(liveTitle,liveButtons,liveStop,muteWrap,liveStatus,liveHint);selector.append(livebox);
 // Progress/status: cancel is distinct from stopping live capture.
 const progressWrap=text('section',undefined,'rm-box rm-progress');
 progressWrap.hidden=true;
 const progLabel=el('p',{class:'small',role:'status','aria-live':'polite'},'');
 const prog=el('progress',{max:1,value:0,'aria-label':'分析進度'});
 const cancel=button('取消分析','',()=>{(options.onAnalyzeCancel||options.onCancel)?.()});
 progressWrap.append(progLabel,prog,cancel);
 const status=el('p',{class:'status rm-status',role:'status','aria-live':'polite'},'');
 // Timeline panel, always accessible without disrupting other tabs.
 const timeline=text('section',undefined,'rm-box rm-timeline');
 const heading=text('div',undefined,'rm-header');
 heading.append(text('h2','節拍時間軸'));
 const transport=button('播放／暫停','',()=>options.onTogglePlayback?.());
 transport.title='控制目前音檔或 YouTube 播放';
 heading.append(transport);timeline.append(heading);
 const now=text('div',undefined,'rm-current');
 const nowText=text('b','播放位置 00:00.0');
 const currentSection=text('span','尚無時間軸','small');
 now.append(nowText,currentSection);timeline.append(now);
 const contextTitle=el('p',{class:'rm-song','data-user':''},'');
 const summary=text('p','尚未分析音檔，或匯入已儲存的時間軸。','small rm-summary');
 const plot=text('div',undefined,'rm-plot');
 const blockStrip=el('div',{class:'rm-strip',role:'group','aria-label':'音樂段落，可點選跳轉'});
 const playhead=el('span',{class:'rm-playhead','aria-hidden':'true'});
 plot.append(blockStrip,playhead);
 const plotTicks=text('div',undefined,'rm-ticks');plotTicks.append(text('span','00:00'),text('span','—'));
 const legend=text('p','長度代表各段持續時間；圖塊高度反映速度。','small rm-legend');
 timeline.append(contextTitle,summary,plot,plotTicks,legend);
 const splitBar=text('div',undefined,'rm-action-row');
 const split=button('在播放處新增段落','y',splitAtPlayhead);
 const clear=button('清除時間軸','',()=>{
  if(!map)return;
  if(!global.confirm(tr('只會清除目前的編輯畫面，不會刪除已儲存的時間軸。確定清除？')))return;
  map=null;waiting=null;dirty=false;currentSaveId=null;page=0;render();notifyChange();showStatus('已清除目前時間軸。');
 });
 splitBar.append(split,clear);timeline.append(splitBar);
 const empty=text('div',undefined,'rm-empty');
 empty.append(text('p','請在「音檔錄音」上傳音樂，或載入一份測試時間軸。','small'));
 const sample=button('載入測試範例','y',()=>options.onDemo?.());
 empty.append(sample);timeline.append(empty);
 const list=el('div',{class:'rm-list',role:'list','aria-label':'可編輯段落'});timeline.append(list);
 const pager=text('div',undefined,'rm-pager');
 const prev=button('上一頁','',()=>{page=Math.max(0,page-1);renderRows()});
 const pageText=text('span','');
 const next=button('下一頁','',()=>{page++;renderRows()});
 pager.append(prev,pageText,next);timeline.append(pager);
 const manualHelp=text('p','編輯段落時，可指定起點、BPM、拍號及第一拍位置；手動段落會優先使用修正值。拍號辨識是推測，請以實際聆聽核對。','small rm-manual-help');
 timeline.append(manualHelp);
 // Local persistence independent of the legacy song share dialog.
 const saves=text('section',undefined,'rm-box rm-saves');
 saves.append(text('h2','儲存時間軸'));
 const nameLabel=text('label','名稱');nameLabel.htmlFor='rm-name';
 const saveName=el('input',{id:'rm-name',type:'text',maxlength:NAME,placeholder:'例如：練習曲版本 1',autocomplete:'off'});
 nameLabel.append(saveName);
 const exportBar=text('div',undefined,'rm-pair-buttons');
 const save=button('儲存到本機','y',saveLocal),exportB=button('匯出 JSON','',exportMap);
 exportBar.append(save,exportB);
 const selectLabel=text('label','已儲存');selectLabel.htmlFor='rm-saved';
 const saved=el('select',{id:'rm-saved','aria-label':'已儲存時間軸'});
 selectLabel.append(saved);
 const loadBar=text('div',undefined,'rm-action-row');
 const load=button('載入','',loadLocal),delSaved=button('刪除','',removeLocal),importB=button('匯入 JSON','',()=>fileInput.click());
 loadBar.append(load,delSaved,importB);
 const fileInput=el('input',{type:'file',accept:'.json,application/json',hidden:'hidden',id:'rm-import'});
 fileInput.addEventListener('change',importMap);
 const storageNote=text('p','時間軸保存在目前瀏覽器；更名可另存版本，匯出 JSON 可備份。檔案不包含音樂，重新開啟時請載入原來的音檔或影片。','small');
 saves.append(nameLabel,exportBar,selectLabel,loadBar,fileInput,storageNote);
 host.append(selector,progressWrap,status,timeline,saves);
 function showStatus(msg,error=false){status.textContent=msg||'';status.classList.toggle('err',!!error)}
 function notifyChange(){const c=options.onChange?.(clone(map),clone(context));if(c)context=contextOf(c,map?.duration)} // the page knows the full id of the recording
 function setMode(m,opts={}){
  if(!MODES.includes(m))return mode;
  if(m!==mode&&opts.notify!==false)options.onMode?.(m);
  mode=m;
  for(const k of MODES)modeButtons[k].setAttribute('aria-pressed',String(k===mode));
  modeDesc.textContent=MODE_DESC[mode];
  livebox.hidden=mode!=='smart'&&!live.active&&!live.starting;
  return mode;
 }
 function startLive(source){
  if(live.starting||live.active)return;
  setMode('smart',{notify:true});
  setLive({starting:true,status:'正在請求音訊使用權限…'});
  try{
   const p=options.onLiveStart?.(source);
   if(p&&typeof p.catch==='function')p.catch(e=>setLive({starting:false,active:false,status:e?.message||'無法開始即時跟拍。'}));
   if(!options.onLiveStart)setLive({active:false,starting:false,status:'即時跟拍尚未連接。'});
  }catch(e){setLive({starting:false,active:false,status:e?.message||'無法開始即時跟拍。'})}
 }
 function setLive(v={}){
  if(typeof v==='string')v={status:v};
  live={...live,...v};
  if(v.active===false&&v.starting!==true&&v.estimate===undefined)live.estimate=null;
  const busy=live.active||live.starting;
  liveTab.disabled=busy;liveMic.disabled=busy;
  liveStop.hidden=!busy;liveStop.textContent=live.starting?'取消等待':'停止跟拍';
  mute.checked=live.muted!==false;
  const estimate=live.estimate;
  let details=estimate&&bpmOK(estimate.bpm)?'｜'+round(valueNum(estimate.bpm))+' BPM'+(meterOK(estimate.meter)?'・'+estimate.meter:''):'';
  liveStatus.textContent=(live.status||(live.starting?'等待音訊分享…':live.active?'正在跟拍':'尚未開始'))+details;
  livebox.hidden=mode!=='smart'&&!busy;
 }
 function setProgress(value,message){
  if(value===null||value===undefined||value===false){progress=null;progressWrap.hidden=true;return}
  progress=validNum(value)?clamp(value,0,1):null;progressWrap.hidden=false;
  const label=message||'正在分析音檔…';
  progLabel.textContent=label+(progress!==null&&progress<1?' '+Math.round(progress*100)+'%':'');
  if(progress!==null)prog.value=progress;else prog.removeAttribute('value');
  cancel.hidden=progress===1;
  if(progress===1)setTimeout(()=>{if(progress===1){progressWrap.hidden=true}},1600);
 }
 function setAnalysisStatus(s,error=false){showStatus(typeof s==='string'?s:s?.message||'',error||!!s?.error)}
 function setContext(c={}){context=contextOf(c,map?.duration);if(!dirty)fillName(saveName,titleOf(context));render()}
 let waiting=null; // newest live map while a field in the list has the focus
 const sameSource=c=>{const n=contextOf(c);return n.id||context.id?n.id===context.id:n.name===context.name};
 const editing=()=>list.contains(document.activeElement)&&/^(INPUT|SELECT)$/.test(document.activeElement.tagName);
 /* An edit was made on the rows as shown; carry it to the newest map. Returns the row there. */
 function catchUp(i){
  if(!waiting||!map?.sections[i])return i;
  const s=map.sections[i],mid=i?s.start+Math.min(.5,(s.end-s.start)/2):0;flush();
  let j=map.sections.length-1;while(j>0&&map.sections[j].start>mid)j--;return j;
 }
 // show the newest map; a saved copy no longer matches it
 const flush=()=>{if(!waiting)return false;map=waiting;waiting=null;if(currentSaveId)dirty=true;return true};
 list.addEventListener('focusout',()=>setTimeout(()=>{if(!editing()&&flush())render()}));
 function setMap(raw,c=context,opts={}){
  try{
   const next=raw?normalizeMap(raw,c):null;
   // smart-follow refreshes the same piece every few seconds: whatever is being typed,
   // the page, the unsaved mark and the saved copy it belongs to all stay as they are
   if(opts.keep&&next&&map&&sameSource(c)){
    context=contextOf(c,next.duration);if(editing()){waiting=next;return clone(next)}
    waiting=null;map=next;if(currentSaveId)dirty=true;page=Math.min(page,Math.max(0,Math.ceil(map.sections.length/PAGE)-1));render();return clone(map);
   }
   waiting=null;map=next;context=contextOf(c,map?.duration);page=0;dirty=false;currentSaveId=null;
   fillName(saveName,titleOf(context));render();
   if(opts.notify)notifyChange();
   return clone(map);
  }catch(e){showStatus(e.message,true);return null}
 }
 function activeIndex(sec=position){
  if(!map||!map.sections.length)return -1;
  let lo=0,hi=map.sections.length-1;
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(map.sections[mid].start<=sec)lo=mid;else hi=mid-1}
  return lo;
 }
 function setPosition(sec){
  position=validNum(sec)?Math.max(0,valueNum(sec)):0;
  const index=activeIndex();
  const key=Math.floor(position*10)+'|'+index;
  if(key===lastPositionKey)return;lastPositionKey=key;
  nowText.textContent='播放位置 '+fmt(position,true);
  if(map){
   const s=map.sections[index];
   currentSection.textContent=s?('第 '+(index+1)+' 段・'+s.bpm+' BPM・'+(s.meter==='free'?'自由拍':s.meter)):'—';
   playhead.style.left=clamp(position/map.duration*100,0,100)+'%';
   if(index!==activeRow){
    activeRow=index;
    for(const row of list.children)row.classList.toggle('rm-active',Number(row.dataset.index)===index);
    for(const block of blockStrip.children)block.classList.toggle('rm-playing',Number(block.dataset.index)===index);
   }
  }else{currentSection.textContent='尚無時間軸';playhead.style.left='0%';activeRow=-1}
 }
 function readPosition(){
  let v;try{v=options.getPosition?.()}catch{}
  return validNum(v)?Math.max(0,valueNum(v)):position;
 }
 function seek(v){
  const sec=map?clamp(v,0,map.duration):Math.max(0,valueNum(v)||0);
  setPosition(sec);options.onSeek?.(sec);
 }
 function markManual(s){
  s.manual=true;s.confidence=null;s.meterConfidence=null;delete s.beats;for(const k of ['live','unheard','silent','hush','guess','alt'])delete s[k];
 }
 function recalc(){
  if(!map)return;
  map.sections.sort((a,b)=>a.start-b.start);
  map.sections.forEach((s,i)=>{s.end=i+1<map.sections.length?map.sections[i+1].start:map.duration});
  const first=map.sections[0];
  if(first){if(!bpmOK(map.bpm))map.bpm=first.bpm;if(!meterOK(map.meter))map.meter=first.meter;if(!unitOK(map.unit))map.unit=first.unit;if(!validNum(map.anchor))map.anchor=first.anchor}
 }
 function editSegment(i,key,v){
  i=catchUp(i);
  if(!map||!map.sections[i])return;
  const s=map.sections[i];
  if(key==='start'){
   if(i===0){showStatus('第一段起點固定為 0 秒。',true);return renderRows()}
   const n=valueNum(v),prev=map.sections[i-1].start,next=i+1<map.sections.length?map.sections[i+1].start:map.duration;
   if(!Number.isFinite(n)||n<=prev+.005||n>=next-.005){showStatus('段落起點必須位在前後段落之間。',true);return renderRows()}
   s.start=round(n);s.anchor=s.start;
   markManual(map.sections[i-1]);
  }else if(key==='bpm'){
   if(!bpmOK(v)){showStatus('BPM 必須介於 20–300。',true);return renderRows()}
   s.bpm=round(valueNum(v));
  }else if(key==='meter'){
   const m=String(v).trim().replace(/／/g,'/').replace(/\s/g,'');
   if(!meterOK(m)){showStatus('拍號請輸入 1–16／2、4、8、16、32，例如 7/8；或 free。',true);return renderRows()}
   s.meter=m;if(m==='free')s.unit='q';
  }else if(key==='unit'){
   if(!unitOK(v)||s.meter==='free'&&v!=='q'){showStatus('主拍音符單位不正確。',true);return renderRows()}
   s.unit=v;
  }else if(key==='anchor'){
   const n=valueNum(v);
   if(!Number.isFinite(n)||n<s.start-.005||n>=s.end){showStatus('第一拍時間必須在本段之內。',true);return renderRows()}
   s.anchor=round(n);
  }else return;
  markManual(s);recalc();dirty=true;
  render();notifyChange();showStatus('已套用手動修正，可儲存本次時間軸。');
 }
 function removeSegment(i){
  i=catchUp(i);
  if(!map||map.sections.length<2)return;
  // First segment cannot be removed without leaving a hole. Merge any other into its predecessor.
  if(i===0){showStatus('第一段不可刪除，可直接修改速度與拍號。',true);return}
  map.sections.splice(i,1);markManual(map.sections[i-1]);recalc();dirty=true;
  page=Math.min(page,Math.max(0,Math.ceil(map.sections.length/PAGE)-1));
  render();notifyChange();showStatus('段落已合併至前一段。');
 }
 function splitAtPlayhead(){
  flush();
  const p=round(readPosition());
  if(!map){
   let settings={};try{settings=options.getSettings?.()||{}}catch{}
   if(!validNum(context.duration)||context.duration<=0){showStatus('請先上傳音檔、載入 YouTube 或測試範例，再新增段落。',true);return}
   const b=bpmOK(settings.bpm)?valueNum(settings.bpm):92;
   const m=meterOK(settings.meter)?settings.meter:'4/4';
   const u=unitOK(settings.unit)?settings.unit:'q';
   map=normalizeMap({duration:context.duration,bpm:b,meter:m,unit:u,sections:[{start:0,bpm:b,meter:m,unit:u,anchor:0,manual:true}]},context);
   if(p>.02&&p<map.duration-.02){map.sections.push({...map.sections[0],start:p,anchor:p})}
  }else{
   if(p<=.02||p>=map.duration-.02){showStatus('播放位置需在音樂開始與結束之間。',true);return}
   if(map.sections.some(s=>Math.abs(s.start-p)<.025)){showStatus('此處已有段落起點。',true);return}
   if(map.sections.length>=MAX_ROWS){showStatus('時間軸段落數已達上限。',true);return}
   const i=activeIndex(p),s=map.sections[i],nextS={...s,start:p,anchor:p};
   markManual(nextS);markManual(s);map.sections.splice(i+1,0,nextS);
  }
  recalc();dirty=true;page=Math.floor(activeIndex(p)/PAGE);render();notifyChange();showStatus('已在 '+fmt(p,true)+' 新增段落。');
 }
 function numberInput(label,v,attrs,onChange){
  const l=text('label',label),i=el('input',{type:'number',inputmode:'decimal',value:round(v),...attrs});
  i.addEventListener('change',()=>onChange(i.value));l.append(i);return l;
 }
 function renderRows(){
  const oldScroll=list.scrollTop;
  list.replaceChildren();
  if(!map){pager.hidden=true;return}
  const count=map.sections.length,pages=Math.max(1,Math.ceil(count/PAGE));page=Math.min(page,pages-1);
  for(let i=page*PAGE;i<Math.min(count,(page+1)*PAGE);i++){
   const s=map.sections[i],row=el('div',{class:'rm-segment','data-index':i,role:'listitem'});
   row.classList.toggle('rm-active',activeIndex()===i);
   const hdr=text('div',undefined,'rm-seg-head');
   const title=text('div',undefined,'rm-seg-head-label');title.append(text('b',(i+1)+'. '+fmt(s.start,true)+'–'+fmt(s.end,true)));
   const quality=text('span',s.manual?'手動修正':s.unheard?'尚未聆聽，暫用鄰近速度':s.silent&&s.hush?(count>1?'靜音，沿用鄰近速度':'靜音，沿用原本的速度'):s.silent?(count>1?'聽不到拍點，沿用鄰近速度':'聽不到拍點，沿用原本的速度'):'速度信心 '+confidenceText(s.confidence)+(s.alt?'・也可能是 '+s.alt+' BPM':'')+(s.guess?'・拍號待確認':s.meterConfidence!=null&&!s.unheard&&!s.silent?'・拍號 '+confidenceText(s.meterConfidence):''),'small rm-quality');title.append(quality);
   const go=button('跳至','',()=>seek(s.start));
   const rem=button('合併','',()=>removeSegment(i));rem.disabled=i===0||count===1;rem.title='移除此段，併入前一段';
   hdr.append(title,go,rem);row.append(hdr);
   const grid=text('div',undefined,'rm-seg-grid');
   const start=numberInput('起點（秒）',s.start,{min:0,max:map.duration,step:.01,'aria-label':'第 '+(i+1)+' 段起點'},v=>editSegment(i,'start',v));
   start.querySelector('input').disabled=i===0;
   const bpm=numberInput('BPM',s.bpm,{min:20,max:300,step:.01,'aria-label':'第 '+(i+1)+' 段 BPM'},v=>editSegment(i,'bpm',v));
   const mLabel=text('label','拍號'),m=el('input',{type:'text',value:s.meter,placeholder:'7/8',maxlength:6,'aria-label':'第 '+(i+1)+' 段拍號'});
   m.addEventListener('change',()=>editSegment(i,'meter',m.value));mLabel.append(m);
   const uLabel=text('label','主拍單位'),u=el('select',{'aria-label':'第 '+(i+1)+' 段主拍單位'});
   for(const [id,name]of Object.entries(UNIT_LABELS)){const o=el('option',{value:id},name);u.append(o)}u.value=s.unit;u.disabled=s.meter==='free';u.addEventListener('change',()=>editSegment(i,'unit',u.value));uLabel.append(u);
   const anchor=numberInput('第一拍位置（秒）',s.anchor,{step:.01,min:s.start,max:s.end,'aria-label':'第 '+(i+1)+' 段第一拍位置'},v=>editSegment(i,'anchor',v));anchor.classList.add('rm-anchor');
   grid.append(start,bpm,mLabel,uLabel,anchor);row.append(grid);list.append(row);
  }
  list.scrollTop=oldScroll;
  pager.hidden=pages===1;prev.disabled=page===0;next.disabled=page>=pages-1;pageText.textContent=(page+1)+'／'+pages+' 頁';
 }
 function renderPlot(){
  blockStrip.replaceChildren();
  if(!map){plot.hidden=true;plotTicks.hidden=true;legend.hidden=true;return}
  plot.hidden=false;plotTicks.hidden=false;legend.hidden=false;
  const min=Math.min(...map.sections.map(s=>s.bpm)),max=Math.max(...map.sections.map(s=>s.bpm));
  map.sections.forEach((s,i)=>{
   const pct=(s.end-s.start)/map.duration*100;
   const b=button(pct>13?String(s.bpm):'','rm-block',()=>seek(s.start));
   b.style.flexBasis=pct+'%';b.style.setProperty('--rm-height',max===min?'64%':(22+(s.bpm-min)/(max-min)*78)+'%');
   b.dataset.index=i;b.dataset.band=String(i%3);
   b.setAttribute('aria-label','第 '+(i+1)+' 段 '+fmt(s.start,true)+'，'+s.bpm+' BPM，'+s.meter);
   b.title=fmt(s.start,true)+'–'+fmt(s.end,true)+'｜'+s.bpm+' BPM｜'+s.meter;
   b.classList.toggle('rm-playing',activeIndex()===i);blockStrip.append(b);
  });plotTicks.lastElementChild.textContent=fmt(map.duration);
 }
 function render(){
  const has=!!map;
  contextTitle.textContent=titleOf(context)|| (has?'未命名時間軸':'');
  if(has){
   let min=Infinity,max=-Infinity;for(const s of map.sections){min=Math.min(min,s.bpm);max=Math.max(max,s.bpm)}
   summary.textContent=fmt(map.duration)+'・'+map.sections.length+' 段・'+(min===max?String(min):min+'–'+max)+' BPM'+(dirty?'・未儲存':'');
  }else summary.textContent='尚未建立音樂時間軸。';
  empty.hidden=has;sample.hidden=has;list.hidden=!has;clear.disabled=!has;save.disabled=!has;exportB.disabled=!has;manualHelp.hidden=!has;
  split.disabled=!has&&!(validNum(context.duration)&&context.duration>0);
  renderPlot();renderRows();lastPositionKey='';setPosition(position);
 }
 function updateSaved(selected){
  let v=[];try{const raw=global.localStorage.getItem(STORE);if(raw){const data=JSON.parse(raw);if(Array.isArray(data))v=data.filter(x=>x&&typeof x.id==='string'&&typeof x.name==='string'&&x.map&&x.context)}}catch(e){showStatus('無法讀取本機儲存；仍可使用 JSON 匯入。',true)}
  savedCache=v;saved.replaceChildren(el('option',{value:''},v.length?'請選擇時間軸':'沒有已儲存的時間軸'));
  for(const item of v){const o=el('option',{value:item.id,'data-user':''},titleOf(item)+'・'+fmt(valueNum(item.map.duration)));saved.append(o)}
  if(selected&&v.some(x=>x.id===selected))saved.value=selected;
  load.disabled=!saved.value;delSaved.disabled=!saved.value;
 }
 saved.addEventListener('change',()=>{load.disabled=delSaved.disabled=!saved.value});
 function writeSaved(arr){try{global.localStorage.setItem(STORE,JSON.stringify(arr));return true}catch(e){showStatus('本機儲存空間不足或不可用，請改用匯出 JSON 備份。',true);return false}}
 function getName(){const n=typedName(saveName)||titleOf(context)||'未命名時間軸';return marked(n)?n:n.slice(0,NAME)} // with the mark; plain() is what gets stored
 function saveLocal(){
  flush();
  if(!map)return;
  const name=getName(),title=plain(name),own=marked(name);
  const prior=savedCache.find(x=>x.id===currentSaveId);
  const replacing=!!prior&&titleOf(prior)===name;
  if(!replacing&&savedCache.length>=MAX_MAPS){showStatus('本機最多保留 '+MAX_MAPS+' 份時間軸。請先匯出備份並手動刪除不需要的記錄。',true);return}
  const id=replacing?prior.id:('rm-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8));
  const item={id,name:title,...(own?{own}:{}),updated:Date.now(),map:clone(map),context:clone(context),mode};
  const arr=[item,...savedCache.filter(x=>x.id!==id)];
  if(!writeSaved(arr))return;
  currentSaveId=id;dirty=false;fillName(saveName,name);updateSaved(id);render();showStatus('已儲存「'+name+'」。');
 }
 function loadLocal(){
  const item=savedCache.find(x=>x.id===saved.value);
  if(!item)return;
  try{
   const newMap=normalizeMap(item.map,item.context);waiting=null;map=newMap;context=contextOf(item.context,map.duration);
   currentSaveId=item.id;dirty=false;page=0;fillName(saveName,titleOf(item));render();notifyChange();
   if(MODES.includes(item.mode))setMode(item.mode,{notify:true});
   showStatus('已載入「'+titleOf(item)+'」。如需跟原音樂同步，請開啟對應的來源。');
  }catch(e){showStatus('此時間軸無法讀取：'+e.message,true)}
 }
 function removeLocal(){
  const item=savedCache.find(x=>x.id===saved.value);if(!item)return;
  if(!global.confirm(plain(tr('刪除已儲存的「'+titleOf(item)+'」？'))))return;
  if(writeSaved(savedCache.filter(x=>x.id!==item.id))){if(currentSaveId===item.id)currentSaveId=null;updateSaved();showStatus('已刪除儲存記錄；目前編輯中的時間軸不受影響。')}
 }
 function exportMap(){
  if(!map)return;
  try{
   const data={format:FORMAT,version:1,name:plain(getName()),...(marked(getName())?{own:true}:{}),context:clone(context),mode,map:clone(map)};
   const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
   const a=el('a',{href:u,download:plain(getName()).replace(/[\\/:*?"<>|]/g,'_')+'.rhythm.json'});
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
   showStatus('已準備時間軸 JSON 下載。');
  }catch(e){showStatus('無法建立下載檔：'+(e.message||'未知錯誤'),true)}
 }
 async function importMap(){
  const file=fileInput.files?.[0];fileInput.value='';
  if(!file)return;
  if(file.size>25*1024*1024){showStatus('時間軸檔案過大（25 MB 上限）。',true);return}
  try{
   const data=JSON.parse(await file.text());
   if(data.format!==FORMAT||data.version!==1)throw Error('不是支援的節拍時間軸 JSON 格式。');
   const imported=normalizeMap(data.map,data.context);
   waiting=null;map=imported;context=contextOf(data.context,map.duration);currentSaveId=null;dirty=true;page=0;fillName(saveName,typeof data.name==='string'?titleOf({name:data.name.slice(0,NAME),own:data.own===true}):titleOf(context));
   render();notifyChange();if(MODES.includes(data.mode))setMode(data.mode,{notify:true});
   showStatus('已匯入時間軸。請儲存或載入相符的音樂來源。');
  }catch(e){showStatus('匯入失敗：'+(e.message||'格式錯誤'),true)}
 }
 function reset(){map=null;waiting=null;context=contextOf({});position=0;page=0;dirty=false;currentSaveId=null;fillName(saveName,'');setMode('fixed',{notify:false});setProgress(null);render()}
 const controller={setMap,getMap:()=>clone(map),getContext:()=>clone(context),setMode,getMode:()=>mode,setPosition,setProgress,setLive,setAnalysisStatus,setContext,reset};
 host._rhythmMapController=controller;
 setMode('fixed',{notify:false});setLive({active:false,starting:false,muted:true,status:''});updateSaved();render();
 return controller;
}
global.RhythmMapUI={mount,normalizeMap,formatTime:fmt};
})(window);
