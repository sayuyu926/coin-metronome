/* Phase 2 live rhythm capture. No captured sound is sent or stored. */
(function (global){
  'use strict';
  const base=typeof document!=='undefined'&&document.currentScript?.src||global.location?.href||'';
  const now=()=>global.performance?.now?.()??Date.now();
  const cap=(v,min,max)=>Math.max(min,Math.min(max,v));
  const timer=(fn,ms)=>global.setInterval(fn,ms);
  function abortError(){const e=new Error('已停止即時跟拍。');e.name='AbortError';return e;}
  function detail(error,source){
    if(error?.code==='no-audio')return '沒有取得分頁聲音。請重新選擇播放 YouTube 的分頁，並開啟「分享分頁音訊」。';
    if(error?.code==='unsupported')return source==='tab'?'這個瀏覽器不支援分享分頁音訊。可改用麥克風跟拍。':'這個環境不支援麥克風。請使用 HTTPS 瀏覽器。';
    if(error?.code==='audio-context')return '無法啟動音訊分析。請確認瀏覽器允許聲音，並再次按下開始跟拍。';
    if(error?.name==='NotAllowedError'||error?.name==='PermissionDeniedError')return source==='tab'?'尚未授權分頁音訊，跟拍未啟動。':'尚未授權麥克風，跟拍未啟動。';
    if(error?.name==='NotFoundError')return source==='tab'?'找不到可分享的分頁聲音。':'找不到麥克風。';
    if(error?.name==='NotReadableError')return '音訊裝置正在使用或無法讀取，請關閉其他錄音程式再試。';
    if(error?.name==='AbortError')return '已停止即時跟拍。';
    return '無法啟動即時跟拍：'+String(error?.message||error||'請再試一次');
  }
  let current=null,lastEstimate=null;
  function valid(s){return !!s&&current===s&&!s.closed;}
  function emit(s,type,arg){if(!valid(s)&&type!=='onEnded'&&arg?.state!=='stopped'&&arg?.state!=='error')return;try{s.opts[type]?.(arg);}catch(e){console.error('RhythmLive callback:',e);}}
  function status(s,state,message,extra={}){emit(s,'onStatus',{state,message,source:s.source,...extra});}
  function halt(s,reason='manual',error){
    if(!s||s.closed)return;
    s.closed=true;if(current===s)current=null;
    if(s.timer)global.clearInterval(s.timer);
    if(s.worker){try{s.worker.terminate();}catch{}s.worker=null;}
    if(s.pending){global.clearTimeout(s.pending.timeout);s.pending.reject(abortError());s.pending=null;}
    try{if(s.node?.port)s.node.port.onmessage=null;else if(s.node)s.node.onaudioprocess=null;}catch{}
    for(const n of [s.media,s.node,s.silent])try{n?.disconnect();}catch{}
    for(const t of s.stream?.getTracks?.()||[])try{t.stop();}catch{}
    try{s.ctx?.close()?.catch?.(()=>{});}catch{}
    // Release PCM immediately, including partial rolling windows.
    s.ring=null;s.sum=0;s.sumCount=0;s.stream=null;s.node=null;s.media=null;s.ctx=null;
    if(error)status(s,'error',detail(error,s.source),{reason});
    else status(s,'stopped',reason==='track-ended'?'音訊分享已結束。':'已停止即時跟拍。',{reason});
    emit(s,'onEnded',{reason,source:s.source,error:error?detail(error,s.source):undefined});
  }
  function alternateEstimate(s,samples,lead){
    if(!global.RhythmAnalysis?.estimate)throw new Error('節拍分析模組尚未載入。');
    return Promise.resolve(global.RhythmAnalysis.estimate(samples,s.sr,{lead}));
  }
  function makeWorker(s){
    if(s.opts.worker===false||typeof global.Worker!=='function'||!base)return;
    try{
      s.worker=new global.Worker(new URL('live-estimate-worker.js',base).href);
      s.worker.onmessage=e=>{
        if(!valid(s)||!s.pending||s.pending.id!==e.data?.id)return;
        const p=s.pending;s.pending=null;global.clearTimeout(p.timeout);if(e.data.error)p.reject(new Error(e.data.error));else p.resolve(e.data.result);
      };
      s.worker.onerror=()=>{
        const pending=s.pending;s.pending=null;try{s.worker?.terminate();}catch{}s.worker=null;
        if(pending){global.clearTimeout(pending.timeout);pending.reject(new Error('worker-unavailable'));}
      };
    }catch{s.worker=null;}
  }
  function runEstimate(s,samples,lead){
    if(!s.worker)return alternateEstimate(s,samples,lead);
    // Structured clone leaves a short-lived snapshot available for worker fallback.
    // The ring is released immediately on stop.
    return new Promise((resolve,reject)=>{
      const id=++s.seq,timeout=global.setTimeout(()=>{
        if(s.pending?.id!==id)return;s.pending=null;try{s.worker?.terminate();}catch{}s.worker=null;reject(new Error('worker-timeout'));
      },8000);s.pending={id,resolve,reject,timeout};
      try{s.worker.postMessage({id,samples,sr:s.sr,lead});}catch(e){global.clearTimeout(timeout);s.pending=null;reject(e);}
    }).catch(e=>{if(!valid(s))throw abortError();if(e?.message==='worker-unavailable'){return alternateEstimate(s,samples,lead);}throw e;});
  }
  const QUIET=4; // seconds without any sound that count as an interruption
  // forget the rolling window and any estimate still being computed from it
  function fresh(s){
    s.epoch++;s.analyzing=false;s.ring?.fill(0);s.index=s.count=s.total=s.phase=s.sum=s.sumCount=s.lastWall=s.lastFrameTotal=0;s.lastRun=-Infinity;
    if(s.pending){const p=s.pending;s.pending=null;global.clearTimeout(p.timeout);p.reject(abortError());try{s.worker?.terminate();}catch{}s.worker=null;makeWorker(s);}
  }
  function writeSample(s,v){s.ring[s.index]=v;s.index=(s.index+1)%s.ring.length;s.count=Math.min(s.ring.length,s.count+1);s.total++;}
  function feed(s,pcm,endWall){
    if(!valid(s)||!s.ring||now()<(s.dropUntil||0))return;
    // Blocks must follow each other. After a dropout the old sound no longer lines up
    // with the new, so the window starts again and the page is told.
    const end=Number.isFinite(endWall)?endWall:now(),gap=s.lastWall?end-pcm.length/s.nativeRate*1000-s.lastWall:0;
    // A broken-off tab often keeps sending pure zeros: that is a dropout as well.
    let top=0;for(let i=0;i<pcm.length;i+=4)top=Math.max(top,Math.abs(pcm[i])||0);
    const back=top>=.0005&&s.quiet>=QUIET;s.quiet=top<.0005?(s.quiet||0)+pcm.length/s.nativeRate:0;
    if(gap>1000||back){fresh(s);status(s,'buffering','聲音中斷過，正在重新聆聽。',{progress:0,gap:true});}
    const inputRate=s.nativeRate,sr=s.sr;
    // Streaming box resampler: consistent phase across blocks; mean reduces
    // aliasing and avoids assuming a 44.1 or 48 kHz device.
    for(let i=0;i<pcm.length;i++){
      const v=Number.isFinite(pcm[i])?pcm[i]:0;
      s.sum+=v;s.sumCount++;s.phase+=sr;
      if(s.phase>=inputRate){writeSample(s,s.sum/s.sumCount);s.phase-=inputRate;s.sum=0;s.sumCount=0;}
    }
    s.lastWall=end;
  }
  function snapshot(s){
    const n=Math.min(s.count,s.ring.length),a=new Float32Array(n),start=(s.index-n+s.ring.length)%s.ring.length;
    const first=Math.min(n,s.ring.length-start);a.set(s.ring.subarray(start,start+first),0);
    if(first<n)a.set(s.ring.subarray(0,n-first),first);
    return a;
  }
  async function cycle(s){
    if(!valid(s)||!s.ready)return;
    const t=now(),sec=s.count/s.sr;
    if(!s.lastWall||t-s.lastWall>4500||s.quiet>=QUIET){
      if(t-s.lastNotice>3000){s.lastNotice=t;status(s,'waiting','等待音訊；請確認影片正在播放且沒有靜音。',{progress:Math.min(1,sec/s.minSeconds)});}return;
    }
    if(sec<s.minSeconds){
      if(t-s.lastNotice>900){s.lastNotice=t;status(s,'buffering','正在建立節拍模型，已聽取 '+Math.floor(sec)+' 秒。',{progress:Math.min(1,sec/s.minSeconds)});}return;
    }
    if(s.analyzing||t-s.lastRun<s.updateSeconds*1000||s.total-s.lastFrameTotal<s.sr*1.5)return;
    s.analyzing=true;s.lastRun=t;s.lastFrameTotal=s.total;
    const epoch=s.epoch,long=snapshot(s),samples=long.subarray(Math.max(0,long.length-Math.ceil(s.sr*s.windowSeconds))),lead=(long.length-samples.length)/s.sr,capturedAt=s.lastWall,windowStart=capturedAt-samples.length/s.sr*1000;
    try{
      let energy=0,peak=0;for(let i=0;i<samples.length;i++){const v=samples[i];energy+=v*v;peak=Math.max(peak,Math.abs(v));}
      const rms=Math.sqrt(energy/samples.length);
      if(rms<.00025||peak<.0015){status(s,'waiting','暫時聽不到明顯聲音，等待下一段音訊。',{progress:1});return;}
      const result=await runEstimate(s,long,lead),finishedAt=now();
      if(!valid(s)||epoch!==s.epoch)return;
      if(finishedAt-capturedAt>Math.max(6500,s.updateSeconds*2200)){status(s,'listening','上一段分析已過時，將使用最新音訊。',{progress:1});return;}
      if(!result||!Number.isFinite(+result.bpm)||+result.bpm<20||+result.bpm>300||!(+result.confidence>=.12)){
        status(s,'listening','目前拍點不明顯；繼續聆聽，不任意更改節拍。',{progress:1,unclear:true});return;
      }
      const clipLength=samples.length/s.sr,beats=Array.from(result.beats||[]).map(Number).filter(x=>Number.isFinite(x)&&x>=0&&x<=clipLength+.25).sort((a,b)=>a-b),latestBeat=beats.length?beats[beats.length-1]:null;
      const inferred=Number.isFinite(+result.anchor)&&result.anchor!=null&&+result.anchor>=0&&+result.anchor<=clipLength+.25;
      const originalAnchor=inferred?+result.anchor:null;
      const anchorIsDownbeat=inferred&&+result.meterConfidence>=.45;
      // The initial inferred bar onset can be 12s old. Follow the most recent
      // observed bar onset in the beat sequence instead, minimizing phase drift.
      let anchor=inferred?originalAnchor:latestBeat;
      if(anchorIsDownbeat&&beats.length){
        const [num,den]=String(result.meter||'').split('/').map(Number);
        const unit={w:1,h:.5,q:.25,dq:.375,e:.125,s:.0625,t:.03125,dh:.75,de:.1875}[result.unit];
        const bar=num/den/unit,n=Math.round(bar),period=60/result.bpm;
        if(Number.isFinite(bar)&&Math.abs(n-bar)<.02&&n>=1&&n<=32){
          let index=0;for(let i=1;i<beats.length;i++)if(Math.abs(beats[i]-anchor)<Math.abs(beats[index]-anchor))index=i;
          if(Math.abs(beats[index]-anchor)<Math.max(.12,.4*period)){const recent=index+Math.floor((beats.length-1-index)/n)*n;anchor=beats[recent];}
        }
      }
      const anchorWallTime=anchor==null?null:windowStart+anchor*1000;
      const latestBeatWallTime=latestBeat==null?null:windowStart+latestBeat*1000;
      const normalized={...result,bpm:+result.bpm,anchor,originalAnchor,beats:beats.length?beats:[],source:s.source,
        windowStart,windowEnd:capturedAt,capturedAt,finishedAt,sampleRate:s.sr,sampleSeconds:clipLength,
        anchorWallTime,anchorIsDownbeat,age:anchorWallTime==null?null:Math.max(0,(finishedAt-anchorWallTime)/1000),
        latestBeat,latestBeatWallTime,latestBeatAge:latestBeatWallTime==null?null:Math.max(0,(finishedAt-latestBeatWallTime)/1000),analysisLatency:(finishedAt-capturedAt)/1000};
      lastEstimate=normalized;
      emit(s,'onEstimate',normalized);
      status(s,'listening','持續跟拍：'+Math.round(normalized.bpm*10)/10+' BPM'+(normalized.meter&&normalized.meterConfidence>=.45?' • 拍號推測 '+normalized.meter:'')+'，等候下一次更新。',{progress:1,estimate:normalized});
    }catch(e){if(valid(s)&&epoch===s.epoch)status(s,'listening','這一段無法辨識，會繼續聆聽。',{progress:1});}
    finally{if(epoch===s.epoch)s.analyzing=false;}
  }
  async function wire(s){
    const ctx=s.ctx,source=ctx.createMediaStreamSource(s.stream),silent=ctx.createGain();silent.gain.value=0;
    s.media=source;s.silent=silent;s.nativeRate=ctx.sampleRate;
    const closest=ctx.sampleRate%4===0?ctx.sampleRate/4:12000;
    s.sr=Math.round(cap(Number(s.opts.sampleRate)||closest,4000,Math.min(ctx.sampleRate,16000)));
    s.ring=new Float32Array(Math.ceil(s.sr*s.windowSeconds*2)); // the older half only helps with slow music: too few beats in one window
    let processor=null;
    if(ctx.audioWorklet&&typeof global.AudioWorkletNode==='function'&&base){
      try{
        await ctx.audioWorklet.addModule(new URL('live-capture-worklet.js',base).href);
        if(!valid(s))throw abortError();
        processor=new global.AudioWorkletNode(ctx,'rhythm-capture-v2',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
        processor.port.onmessage=e=>{
          const d=e.data;if(!d?.samples)return;
          const wall=now()-Math.max(0,ctx.currentTime-(Number(d.endContextTime)||ctx.currentTime))*1000;
          feed(s,d.samples,wall);
        };
      }catch(e){if(!valid(s))throw abortError();processor=null;}
    }
    if(!processor){
      if(!ctx.createScriptProcessor){const e=new Error('無法建立音訊處理節點。');e.code='audio-context';throw e;}
      processor=ctx.createScriptProcessor(2048,1,1);
      processor.onaudioprocess=e=>{let d=e.inputBuffer.getChannelData(0);feed(s,d,now());try{e.outputBuffer.getChannelData(0).fill(0);}catch{}};
    }
    s.node=processor;source.connect(processor);processor.connect(silent);silent.connect(ctx.destination);
    makeWorker(s);s.ready=true;s.lastRun=-Infinity;s.timer=timer(()=>cycle(s),350);
  }
  async function start(opts={}){
    const source=opts.source==='mic'?'mic':'tab';if(current)halt(current,'restart');lastEstimate=null;
    const windowSeconds=cap(Number(opts.windowSeconds)||12,8,24),minSeconds=cap(Number(opts.minSeconds)||8,6,windowSeconds),updateSeconds=cap(Number(opts.updateSeconds)||3,1.5,8);
    const s={opts,source,windowSeconds,minSeconds,updateSeconds,closed:false,ready:false,seq:0,epoch:0,index:0,count:0,total:0,phase:0,sum:0,sumCount:0,lastWall:0,lastNotice:0,lastFrameTotal:0,analyzing:false};current=s;
    status(s,'requesting',source==='tab'?'請選擇播放 YouTube 的分頁並開啟「分享分頁音訊」。':'請允許使用麥克風。',{progress:0});
    try{
      const devices=global.navigator?.mediaDevices,method=source==='tab'?'getDisplayMedia':'getUserMedia';
      if(typeof devices?.[method]!=='function'){const e=new Error('不支援音訊擷取');e.code='unsupported';throw e;}
      // The chooser must run directly in the button's originating gesture,
      // before any await. The capture graph never forwards the input to speakers.
      const pendingStream=source==='tab'?devices.getDisplayMedia({video:true,audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,suppressLocalAudioPlayback:false},preferCurrentTab:true,selfBrowserSurface:'include'}):devices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
      const Audio=global.AudioContext||global.webkitAudioContext;
      if(!Audio){let e=new Error('此環境沒有 Web Audio。');e.code='audio-context';// Handle eventual capture result although construction failed.
        Promise.resolve(pendingStream).then(stream=>stream.getTracks().forEach(t=>t.stop()),()=>{});throw e;}
      try {s.ctx=new Audio();s.ctx.resume()?.catch?.(()=>{});}catch(e){Promise.resolve(pendingStream).then(stream=>stream.getTracks().forEach(t=>t.stop()),()=>{});throw e;}
      const media=await pendingStream;
      if(!valid(s)){media.getTracks().forEach(t=>t.stop());throw abortError();}
      s.stream=media;
      const audioTracks=media.getAudioTracks();
      if(!audioTracks?.length){const e=new Error('分享來源沒有音軌。');e.code='no-audio';throw e;}
      for(const track of media.getTracks()){
        track.addEventListener('ended',()=>{if(valid(s))halt(s,'track-ended');},{once:true});
      }
      if(audioTracks.some(t=>t.readyState==='ended'))throw new Error('音訊分享已結束。');
      await wire(s);if(!valid(s))throw abortError();
      try{s.ctx.resume()?.catch?.(()=>{});}catch{}
      status(s,'buffering','已啟動即時跟拍，正在分析前 '+minSeconds+' 秒。',{progress:0});
      return {source,sampleRate:s.sr,windowSeconds,minSeconds,updateSeconds};
    }catch(e){try{e.userMessage=detail(e,source);}catch{}if(valid(s))halt(s,'error',e);throw e;}
  }
  function reset(){
    const s=current;if(!valid(s)||!s.ready)return false;
    fresh(s);s.lastNotice=now();s.dropUntil=now()+250;lastEstimate=null;
    status(s,'buffering','播放位置已變更，正在重新聆聽節拍。',{progress:0});return true;
  }
  const api={start,reset,stop:(reason='manual')=>halt(current,reason)};
  Object.defineProperties(api,{active:{get:()=>!!current&&!current.closed},listening:{get:()=>!!current?.ready&&!current.closed},source:{get:()=>current?.source||null},lastEstimate:{get:()=>lastEstimate}});
  global.RhythmLive=api;
})(typeof window!=='undefined'?window:globalThis);
