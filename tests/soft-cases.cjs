/* Soft, slow and quiet playing, and the counter-examples without a beat.
   node tests/soft-cases.cjs [grid|random|noise] [count] [from] [--list] [--check]     ANALYSIS=path compares another version */
'use strict';
const path=require('node:path'),{soft,grid,nothing,NOISE,BPMS}=require('./soft-synth.cjs'),{analyzeTrack,estimate}=require(process.env.ANALYSIS?path.resolve(process.env.ANALYSIS):'../analysis-v2.js');
const args=process.argv.slice(2),flag=f=>args.includes(f),[what='grid',count,from]=args.filter(a=>!a.startsWith('--')),SR=11025,pct=(a,b)=>b?`${a}/${b} (${Math.round(1000*a/b)/10}%)`:'-';
// the same music counted at half, double or triple speed is a known question of its own; anything else is wrong
const judge=(got,bpm,tol=.04)=>{if(!got)return "missed";const q=got/bpm;return Math.abs(q-1)<tol?'right':[2,.5,3,1/3,1.5,2/3,4,.25].some(k=>Math.abs(q/k-1)<.04)?'level':'wrong'};
const tally=()=>({right:0,level:0,wrong:0,missed:0,sure:0,n:0}),add=(t,v,conf)=>{t.n++;t[v]++;if(v!=='right'&&v!=='missed'&&conf>=.55)t.sure++},line=t=>`right ${pct(t.right,t.n)}  half/double ${t.level}  wrong ${t.wrong}  missed ${t.missed}  sure but not right ${t.sure}`;
/* beats that were played and found, and beats reported where nothing sounds */
const beatScore=(truth,beats)=>{let hit=0;for(const t of truth)if(beats.some(b=>Math.abs(b-t)<.12))hit++;return hit};
(async()=>{const t0=Date.now(),bad=[];
  if(what==='grid'){const by={},live={},T=tally(),L=tally();let hit=0,all=0;
    for(const bpm of BPMS)for(const gain of [1,.1,.01])for(const att of [.01,.04,.08,.15])for(const snr of [60,25,15]){const c=grid(bpm,gain,att,snr,1+(+from||0)),r=await analyzeTrack(c.samples,SR),v=judge(r.bpm,bpm),e=estimate(c.samples.slice(0,12*SR),SR),w=judge(e.bpm,bpm);
      for(const k of ['bpm '+bpm,'gain '+gain,'attack '+att,'snr '+snr]){add(by[k]??=tally(),v,r.confidence);add(live[k]??=tally(),w,e.confidence)}add(T,v,r.confidence);add(L,w,e.confidence);hit+=beatScore(c.truth[0].beats,r.beats);all+=c.truth[0].beats.length;if(v!=='right')bad.push(`${bpm} x${gain} attack ${att} ${snr} dB: ${r.bpm} ${r.meter} conf ${r.confidence}`)}
    for(const k in by)console.log(k.padEnd(12),'file:',line(by[k]),' | 12 s:',line(live[k]));console.log('whole file ',line(T),' beats found',pct(hit,all));console.log('12 s window',line(L));
    if(flag('--check')&&(T.right/T.n<.9||T.wrong>T.n*.02||L.wrong>L.n*.02))process.exitCode=1}
  else if(what==='random'){const by={},n=+count||90,a=+from||0,S=tally(),L=tally(),M=tally(),D=tally();let hit=0,all=0,ghost=0,edges=[];
    for(let s=a;s<a+n;s++){const c=soft(s),r=await analyzeTrack(c.samples,SR);let worst=null;
      for(const t of c.truth){const mid=(t.start+t.end)/2,x=r.sections.find(q=>mid>=q.start&&mid<q.end),want=t.bpm+(t.to-t.bpm)*(mid-t.start)/(t.end-t.start),v=judge(x&&!x.silent?x.bpm:null,want,t.to===t.bpm?.04:.08);
        // softer than the room itself: nobody could tell, so it is counted apart
        if(c.snr+20*Math.log10(Math.min(t.gain,t.gainAtEnd??t.gain))<6){add(D,v,x?.confidence);continue}
        add(S,v,x?.confidence);add(by[c.kind]??=tally(),v,x?.confidence);if(v==='right')add(M,x.meter===t.meter?'right':'wrong',x.meterConfidence);if(v!=='right')worst=`${want.toFixed(0)} -> ${x?.silent?'silent':x?.bpm} conf ${x?.confidence}`;
        hit+=beatScore(t.beats,r.beats);all+=t.beats.length;const e=estimate(c.samples.slice(Math.round((mid-6)*SR),Math.round((mid+6)*SR)),SR);add(L,judge(e.bpm,want,t.to===t.bpm?.04:.08),e.confidence)}
      // where tempo or meter really changes: how far away is the nearest reported change?
      if(c.kind==='change in the soft part')for(const t of c.truth.slice(1))edges.push(Math.min(...r.sections.slice(1).map(q=>Math.abs(q.start-t.start)),99));
      if(worst)bad.push(`${s} ${c.label}: ${worst}`)}
    for(const k in by)console.log(k.padEnd(24),line(by[k]));console.log('all sections',line(S),' beats found',pct(hit,all));console.log('12 s window ',line(L));console.log('softer than the room',line(D));console.log('meter, where the tempo is right',line(M));edges.sort((x,y)=>x-y);if(edges.length)console.log('change found: median',edges[edges.length>>1].toFixed(2),'s off; within 1 s',pct(edges.filter(x=>x<1).length,edges.length),'; none within 6 s',edges.filter(x=>x>6).length)}
  else{const n=+count||12,a=+from||0;let files=0,bf=0,wins=0,bw=0;for(const k of NOISE)for(let s=a;s<a+n;s++){const x=nothing(k,s),r=await analyzeTrack(x,SR);files++;if(r.bpm||r.beats.length){bf++;bad.push(`${k} ${s}: file ${r.bpm} conf ${r.confidence}`)}for(const len of [8,10,12])for(let o=0;o+len<=30;o+=len){wins++;const e=estimate(x.subarray(o*SR,(o+len)*SR),SR);if(e.bpm){bw++;bad.push(`${k} ${s}: ${len} s at ${o}: ${e.bpm} conf ${e.confidence}`)}}}
    console.log('no music: tempo made up in',pct(bf,files),'files,',pct(bw,wins),'windows');if(flag('--check')&&(bf||bw))process.exitCode=1}
  if(flag('--list'))console.log(bad.join('\n'));console.log((Date.now()-t0)/1000+' s');
})();
