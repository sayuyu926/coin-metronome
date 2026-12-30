/* RhythmAnalysis v2 — local-only, full-duration onset / beat / meter analysis.
   The tempo and meter are music-information-retrieval estimates, not notation recognition.
   No source audio is uploaded, downloaded, or retained by this module. */
(function (G) {
  'use strict';
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const round=x=>Math.round(x*1000)/1000;
  const bpmRound=x=>Math.round(x*10)/10;
  const med=a=>{const s=a.slice().sort((x,y)=>x-y); return s.length?s[Math.floor(s.length/2)]:0};
  const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
  const mod=(x,n)=>((x%n)+n)%n;
  const pause=()=>new Promise(r=>setTimeout(r,0));
  const abort=()=>new DOMException('分析已取消','AbortError');
  const empty=(duration=0)=>({bpm:null,meter:'4/4',unit:'q',confidence:0,meterConfidence:0,anchor:0,beats:[],duration});
  const WORKER_URL=typeof document!=='undefined'&&document.currentScript?.src||null;
  const N=512, table=new Float32Array(N), cosine=new Float32Array(N/2), sine=new Float32Array(N/2), reverse=new Int16Array(N);
  for(let i=0;i<N;i++){table[i]=.5-.5*Math.cos(2*Math.PI*i/N);let v=i,b=0;for(let j=0;j<9;j++){b=(b<<1)|(v&1);v>>=1}reverse[i]=b}
  for(let i=0;i<N/2;i++){cosine[i]=Math.cos(2*Math.PI*i/N);sine[i]=-Math.sin(2*Math.PI*i/N)}
  function fft(re,im){
    for(let i=0;i<N;i++){const j=reverse[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
    for(let L=2;L<=N;L<<=1){const h=L>>1,step=N/L;for(let j=0;j<h;j++){const c=cosine[j*step],s=sine[j*step];for(let i=j;i<N;i+=L){const k=i+h,r=re[k]*c-im[k]*s,m=re[k]*s+im[k]*c;re[k]=re[i]-r;im[k]=im[i]-m;re[i]+=r;im[i]+=m}}}
  }
  function downsample(x,sr){
    if(sr<=16000)return {x,sr};
    const rate=11025,ratio=sr/rate,y=new Float32Array(Math.max(1,Math.floor(x.length/ratio)));
    for(let i=0;i<y.length;i++){const a=Math.floor(i*ratio),b=Math.min(x.length,Math.max(a+1,Math.floor((i+1)*ratio)));let s=0;for(let j=a;j<b;j++)s+=x[j];y[i]=s/(b-a)}
    return {x:y,sr:rate};
  }
  function makeScanner(samples,sampleRate){
    const d=downsample(samples,sampleRate),x=d.x,sr=d.sr,hop=Math.max(1,Math.round(sr*.010)),fps=sr/hop,F=Math.max(0,Math.ceil(x.length/hop)),flux=new Float32Array(F),accent=new Float32Array(F),rms=new Float32Array(F);
    const re=new Float32Array(N),im=new Float32Array(N),last=new Float32Array(N/2);
    let f=0,peak=0,total=0;
    return {
      F, fps, duration:samples.length/sampleRate, done:()=>f>=F,
      step(count){
        const end=Math.min(F,f+count);
        for(;f<end;f++){
          let sum=0,mx=0;
          for(let i=0;i<N;i++){const j=f*hop+i-(N>>1),z=j>=0&&j<x.length?x[j]:0;re[i]=z*table[i];im[i]=0;sum+=z*z;mx=Math.max(mx,Math.abs(z))}
          fft(re,im);let diff=0,lo=0;
          for(let k=1;k<N/2;k++){
            const mag=Math.sqrt(re[k]*re[k]+im[k]*im[k]),v=Math.log1p(mag*1.6),dd=Math.max(0,v-last[k]);
            diff+=dd;if(k*sr/N<260)lo+=dd;
            last[k]=v;
          }
          flux[f]=diff;
          accent[f]=diff+2*lo;
          rms[f]=Math.sqrt(sum/N);
          peak=Math.max(peak,mx);total+=sum/N;
        }
        return f;
      },
      finish(){
        const pref=new Float64Array(F+1),novelty=new Float32Array(F),aNovel=new Float32Array(F),peaks=[];
        let avg=0;
        for(let i=0;i<F;i++){pref[i+1]=pref[i]+flux[i];avg+=flux[i]}
        avg/=Math.max(1,F);
        for(let i=0;i<F;i++){const l=Math.max(0,i-Math.round(fps*.25)),r=Math.min(F,i+Math.round(fps*.25)+1),baseline=(pref[r]-pref[l])/(r-l);
          novelty[i]=Math.max(0,flux[i]-.58*baseline);aNovel[i]=Math.max(0,accent[i]-.40*baseline);
        }
        const r=Math.max(1,Math.round(fps*.032));
        for(let i=0;i<F;i++){
          const v=novelty[i];if(v<Math.max(.015,avg*.13))continue;
          let isPeak=true;for(let j=Math.max(0,i-r);j<=Math.min(F-1,i+r);j++)if(novelty[j]>v||(novelty[j]===v&&j<i)){isPeak=false;break}
          if(!isPeak)continue;
          const p={t:i/fps,amp:Math.max(.001,aNovel[i]),strength:v,rms:rms[i]};
          // Avoid duplicate spectral transients within one acoustic attack.
          const lastp=peaks[peaks.length-1];if(lastp&&p.t-lastp.t<.065){if(p.strength>lastp.strength)peaks[peaks.length-1]=p}else peaks.push(p);
        }
        return {peaks,fps,duration:samples.length/sampleRate,quiet:peak<.0015||Math.sqrt(total/Math.max(1,F))<.00015,signalRms:Math.sqrt(total/Math.max(1,F))};
      }
    }
  }
  function peaksIn(features,start,end){
    const p=features.peaks;let lo=0,hi=p.length;while(lo<hi){const m=(lo+hi)>>1;if(p[m].t<start)lo=m+1;else hi=m}
    const first=lo;while(lo<p.length&&p[lo].t<end)lo++;return p.slice(first,lo);
  }
  function nearPeak(peaks,t,tol){
    let lo=0,hi=peaks.length;while(lo<hi){const m=(lo+hi)>>1;if(peaks[m].t<t-tol)lo=m+1;else hi=m}
    let best=null,bv=-1;
    for(let j=lo;j<peaks.length&&peaks[j].t<=t+tol;j++){const p=peaks[j],dist=Math.abs(p.t-t),v=p.w*(1-.62*dist/tol);if(v>bv){bv=v;best=p}}
    return best;
  }
  function buildGrid(p,start,end,period,phase){
    const t0=phase+Math.ceil((start-phase)/period)*period,out=[];
    let n=0;for(let t=t0;t<end-.025&&n<5000;t=t0+(++n)*period){
      const k=nearPeak(p,t,Math.min(.105,period*.22));
      out.push({t:k?.t??t,amp:k?.w??0,ideal:t});
    }return out
  }
  function meterOf(grid,p,period,tempoConfidence){
    const a=grid.map(g=>g.amp),n=a.length,m=mean(a),vv=mean(a.map(v=>(v-m)**2));
    if(n<4||m<.01||vv<.0005)return {meter:'4/4',unit:'q',meterConfidence:0,phase:0};
    let best={score:-1,k:4,phase:0,r2:0,contrast:0};
    for(const k of [2,3,4,5,6,7]){
      if(n<k*2.4)continue; // Require repeat evidence, not one loud hit.
      const phases=Array.from({length:k},(_,i)=>a.filter((_,j)=>j%k===i));
      const profile=phases.map(mean);
      const profileR2=phases.reduce((sum,v,i)=>sum+v.length*(profile[i]-m)**2,0)/(n*(vv+.0001));
      for(let ph=0;ph<k;ph++){
        const a1=[],a2=[];
        for(let i=0;i<n;i++)((i%k===ph)?a1:a2).push(a[i]);
        const A=mean(a1),B=mean(a2),contrast=(A-B)/(m+.04);
        if(contrast<=0||a1.length<3)continue;
        const ratio=a1.length/n,between=ratio*(1-ratio)*(A-B)**2,r2=between/(vv+.0001);
        const consistency=1-clamp(Math.sqrt(mean(a1.map(v=>(v-A)**2)))/(A+.15),0,1);
        // Downbeat contrast plus repeatability; mild penalty for long, easy-to-overfit meters.
        const score=.54*r2+.46*profileR2+.08*consistency+.035*Math.min(contrast,3)-.014*(k-2)-.25*k/n;
        if(score>best.score)best={score,k,phase:ph,r2:Math.max(r2,profileR2*.9),contrast,consistency};
      }
    }
    let k=best.k,ph=best.phase;
    let confidence=clamp((best.r2-.14)*1.23,0,1)*clamp(best.contrast/1.0,0,1)*(.7+.3*(best.consistency||0));
    if(confidence<.14){k=4;ph=0;confidence=0}
    // Ternary subdivision evidence: compare actual attacks around 1/3 and 2/3
    // of the pulse to attacks around its binary half. Compound notation only
    // when sustained subdivision evidence exists instead of assuming 2/4 == 6/8.
    let tri=0,bin=0,c=0,triplets=0;
    for(let i=0;i<grid.length-1;i++){const t=grid[i].ideal,dt=grid[i+1].ideal-t;if(dt<.24)continue;
      const tol=Math.min(.055,dt*.10);
      const a3=nearPeak(p,t+dt/3,tol)?.w||0,b3=nearPeak(p,t+2*dt/3,tol)?.w||0;
      tri+=(a3+b3)*.5;if(a3>Math.max(.06,m*.045)&&b3>Math.max(.06,m*.045))triplets++;
      bin+=nearPeak(p,t+dt/2,tol)?.w||0;c++
    }
    const compound=tempoConfidence>=.74&&c>=5&&triplets/c>=.40&&tri/c>Math.max(.065,m*.09)&&tri>1.6*bin;
    let meter=k+'/4',unit='q';
    if(compound&&[2,3,4].includes(k)){meter=(k*3)+'/8';unit='dq';confidence=Math.max(confidence,clamp(.22+1.2*(tri-bin)/(c*m+.01),0,.60))}
    // If no convincing meter, give a transparent editable 4/4 fallback.
    return {meter,unit,meterConfidence:round(confidence),phase:ph};
  }
  function estimateWindow(features,start=0,end=features.duration){
    const duration=end-start,raw=peaksIn(features,start,end);
    if(features.quiet||duration<3||raw.length<4)return empty(duration);
    const norm=Math.max(.01,med(raw.map(p=>p.amp)),mean(raw.map(p=>p.amp))*.38);
    const p=raw.map(z=>({...z,w:clamp(z.amp/norm,.035,5)}));
    const maxLag=Math.min(Math.floor(duration*.8*100),650),hist=new Float32Array(maxLag+3);
    for(let i=0;i<p.length;i++){for(let j=i+1;j<p.length;j++){
      const dt=p[j].t-p[i].t;if(dt>maxLag/100)break;if(dt<.16)continue;
      const x=dt*100,k=Math.round(x),v=Math.sqrt(p[i].w*p[j].w);
      for(let d=-2;d<=2;d++)if(k+d>=0&&k+d<hist.length)hist[k+d]+=v*Math.max(0,1-Math.abs(x-(k+d))/2.6);
    }}
    const h=t=>{const x=t*100,k=Math.floor(x);return k+1<hist.length&&k>=0?(hist[k]*(1-(x-k))+hist[k+1]*(x-k))/Math.max(.25,1-t/duration):0};
    const sal=t=>{const bpm=60/t,prior=Math.exp(-.5*(Math.log2(bpm/106)/1.38)**2);
      let s=h(t)+.51*h(2*t)+.28*h(3*t)+.17*h(4*t);return s*prior};
    const candidates=[];
    // Generate multiple candidate periodicities, including slow/fast halves, instead
    // of restricting to a single whole-track tempo.
    for(let i=20;i<=Math.min(300,maxLag);i++){
      const t=i/100,s=sal(t);
      if(i===20||i===300||(s>=sal((i-1)/100)&&s>=sal((i+1)/100)))candidates.push({t,s});
    }
    candidates.sort((a,b)=>b.s-a.s);if(!candidates.length||candidates[0].s<=0)return empty(duration);
    const top=candidates.slice(0,10);
    let best=null;
    for(const z of top){
      let t=z.t,score=z.s;
      for(let d=-.014;d<=.0141;d+=.001){const q=clamp(z.t+d,.20,3),s=sal(q);if(s>score){score=s;t=q}}
      let shift=0,con=-1;
      const tol=Math.min(.075,t*.13);
      // Search phase anchored by observed events.
      for(let k=0;k<Math.min(160,p.length);k++){
        const phase=mod(p[k].t-start,t);let sum=0;
        for(const q of p){const f=mod(q.t-start-phase+t*.5,t)-t*.5;sum+=Math.pow(q.w,1.24)*Math.exp(-.5*(f/tol)**2)}
        if(sum>con){con=sum;shift=start+phase}
      }
      const grid=buildGrid(p,start,end,t,shift),hit=grid.filter(g=>g.amp>0).length,coverage=hit/Math.max(1,grid.length),
        strong=p.reduce((s,q)=>s+q.w**1.24,0),concentration=con/(strong||1);
      const meanHit=mean(grid.map(g=>g.amp));
      const merit=score*(.16+.84*coverage)*(.30+.70*concentration)*(.82+.18*Math.min(meanHit,1.5)/1.5);
      if(!best||merit>best.merit)best={t,grid,shift,coverage,concentration,merit};
    }
    if(!best||best.grid.length<3)return empty(duration);
    // Refine pulse spacing using matched actual events. A local fit improves
    // integer/fractional BPM without claiming precise tempo in an unstable window.
    const g=best.grid;let sx=0,sy=0,sxx=0,sxy=0,c=0;
    for(let i=0;i<g.length;i++)if(g[i].amp>.15){sx+=i;sy+=g[i].t;sxx+=i*i;sxy+=i*g[i].t;c++}
    const den=c*sxx-sx*sx;let period=best.t;
    if(c>=4&&den>0){const q=(c*sxy-sx*sy)/den;if(Math.abs(q/period-1)<.045)period=q}
    const confidence=round(clamp((.52*best.coverage+.48*best.concentration)*Math.min(1,(g.length-1)/7),0,1)),mt=meterOf(g,p,period,confidence);
    if(confidence<.18)return empty(duration);
    const anchor=g[Math.min(mt.phase,g.length-1)]?.t??g[0]?.t??start;
    return {bpm:bpmRound(clamp(60/period,20,300)),meter:mt.meter,unit:mt.unit,confidence,meterConfidence:mt.meterConfidence,anchor:round(anchor),beats:g.map(b=>round(b.t)),duration};
  }
  function estimate(samples,sampleRate){
    if(!samples||!samples.length||!Number.isFinite(sampleRate)||sampleRate<1000)return empty();
    const scan=makeScanner(samples,sampleRate);scan.step(Infinity);
    return estimateWindow(scan.finish());
  }

  function normalizeSection(s,end){
    return {start:round(s.start),end:round(end),bpm:s.bpm==null?null:bpmRound(s.bpm),meter:s.meter||'4/4',unit:s.unit||'q',confidence:round(s.confidence||0),meterConfidence:round(s.meterConfidence||0),anchor:round(s.anchor||s.start||0)};
  }
  const speedDifferent=(a,b)=>!!a?.bpm&&!!b?.bpm&&Math.abs(a.bpm-b.bpm)>Math.max(3.5,a.bpm*.055);
  const meterDifferent=(a,b)=>a?.meter!==b?.meter&&b?.meterConfidence>.32&&a?.meterConfidence>.15;
  const materiallyDifferent=(a,b)=>speedDifferent(a,b)||meterDifferent(a,b);
  function windowSections(windows,duration){
    const good=windows.filter(w=>w.bpm!=null);
    // 2/4 versus 4/4 is particularly ambiguous when the middle of a 4/4
    // measure also has a strong accent. Prefer editable conventional 4/4
    // when the evidence for an alternating two-beat bar is weak.
    for(const w of good)if(w.meter==='2/4'&&w.meterConfidence<.42){w.meter='4/4';w.unit='q';w.meterConfidence*=.70}
    if(!good.length)return [normalizeSection({...empty(duration),start:0},duration)];
    // Low-confidence meter estimates inherit closest well-supported local meter;
    // they must not create arbitrary time-signature transitions.
    const supported=good.filter(x=>x.meterConfidence>=.25);
    for(const w of good)if(w.meterConfidence<.20&&supported.length){
      let b=supported[0];for(const x of supported)if(Math.abs(x.center-w.center)<Math.abs(b.center-w.center))b=x;
      if(Math.abs(b.center-w.center)<12){w.meter=b.meter;w.unit=b.unit}
    }
    // Suppress a single overlapping window that straddles a transition. Keep
    // actual sustained meter changes; only suppress the isolated vote.
    const votes=good.map(x=>({meter:x.meter,unit:x.unit,confidence:x.meterConfidence,center:x.center}));
    for(let i=1;i<good.length-1;i++){
      const a=votes[i-1],b=votes[i],c=votes[i+1];
      if(a.meter===c.meter&&b.meter!==a.meter&&a.confidence>=.22&&c.confidence>=.22&&c.center-a.center<10){
        good[i].meter=a.meter;good[i].unit=a.unit;good[i].meterConfidence=round(.8*Math.min(a.confidence,c.confidence));
      }
    }
    const sections=[],first={...good[0],start:0,samples:[good[0]],anchor:good[0].anchor};
    let current=first;
    const representative=s=>{const hits=s.samples.filter(x=>x.confidence>=.30);if(hits.length){s.bpm=med(hits.map(x=>x.bpm));s.confidence=mean(hits.map(x=>x.confidence));s.meterConfidence=mean(hits.map(x=>x.meterConfidence))}return s};
    for(let i=1;i<good.length;i++){
      const w=good[i],prev=good[i-1],following=good[i+1];
      // Stable new local tempo/meter, not a single transient outlier. Allow final
      // short sections and gradual shifts without hiding the user-visible changes.
      const speedDiff=speedDifferent(current,w),meterDiff=meterDifferent(current,w),diff=speedDiff||meterDiff;
      const stable=speedDiff?(!following||!speedDifferent(w,following)||Math.abs(w.bpm-current.bpm)>current.bpm*.14)
        :(meterDiff&&(following?following.meter===w.meter&&following.meterConfidence>.27:w.meterConfidence>.63));
      if(diff&&stable&&w.center-current.start>=4&&w.confidence>=.28){
        let b=Math.max(current.start+.2,Math.min(duration-.05,(prev.center+w.center)/2));
        // A measured beat nearest boundary is used as a starting guess.
        const candidates=w.beats.concat(prev.beats).filter(t=>t>=current.start+.2&&t<duration-.05);
        if(candidates.length)b=candidates.reduce((a,t)=>Math.abs(t-b)<Math.abs(a-b)?t:a,candidates[0]);
        sections.push(normalizeSection(representative(current),b));
        current={...w,start:b,samples:[w],anchor:w.anchor};
      }else current.samples.push(w);
    }
    sections.push(normalizeSection(representative(current),duration));
    // Two overlapping windows can vote for a spurious long meter right on a
    // tempo change. Merge short uncertain rows into the stronger adjacent
    // section when they are already at that section's same tempo and pulse unit.
    const sameSpeed=(a,b)=>a&&b&&a.unit===b.unit&&Math.abs(a.bpm-b.bpm)<=Math.max(3,a.bpm*.035);
    const ambiguous=(a,b)=>new Set([a.meter,b.meter]).size===2&&(
      [a.meter,b.meter].every(m=>m==='2/4'||m==='4/4')||
      [a.meter,b.meter].every(m=>m==='6/8'||m==='12/8'));
    for(let i=0;i<sections.length;i++){
      const a=sections[i],prev=sections[i-1],next=sections[i+1];
      if(a.end-a.start>=7.4)continue;
      const reliableNeighbor=b=>sameSpeed(a,b)&&a.meter!==b.meter&&(
        a.meterConfidence<.50&&b.meterConfidence>a.meterConfidence+.08||
        ambiguous(a,b)&&b.meterConfidence>a.meterConfidence+.04&&b.confidence>a.confidence+.045
      );
      if(reliableNeighbor(prev)){prev.end=a.end;sections.splice(i,1);i--}
      else if(reliableNeighbor(next)){next.start=a.start;sections.splice(i,1);i--}
    }
    // Determine pulse alignment for each approximate transition if an estimated
    // anchor is inside the neighboring analysis window.
    for(const s of sections){const period=60/(s.bpm||100);let a=s.anchor+Math.round((s.start-s.anchor)/period)*period;s.anchor=round(clamp(a,s.start-period,s.end))}
    return sections;
  }
  function trackBeats(features,sections,windows){
    const out=[];
    for(let i=0;i<sections.length;i++){
      const s=sections[i];if(!s.bpm)continue;const local=peaksIn(features,Math.max(0,s.start-.5),Math.min(features.duration,s.end+.5)),normal=Math.max(.01,med(local.map(p=>p.amp))),p=local.map(z=>({...z,w:clamp(z.amp/normal,.04,5)}));
      const nearWins=windows.filter(w=>w.bpm&&w.center>=s.start-10&&w.center<=s.end+10);
      const periodAt=t=>{
        let a=null,b=null;for(const w of nearWins){if(w.center<=t)a=w;else{b=w;break}}
        // Don't mix contradictory metric pulse units across section changes.
        if(a&&(a.unit!==s.unit||Math.abs(a.bpm/s.bpm-1)>.28))a=null;
        if(b&&(b.unit!==s.unit||Math.abs(b.bpm/s.bpm-1)>.28))b=null;
        const v=a&&b?a.bpm+(b.bpm-a.bpm)*clamp((t-a.center)/(b.center-a.center),0,1):a?.bpm||b?.bpm||s.bpm;
        return 60/clamp(v,20,300);
      };
      let period=60/s.bpm,t=s.anchor+Math.ceil((s.start-s.anchor)/period)*period,count=0;
      while(t<s.end-.02&&count++<Math.ceil((s.end-s.start)*5.5)+4){
        const p1=periodAt(t),tol=Math.min(.10,p1*.21),hit=nearPeak(p,t,tol),at=hit?.t??t;
        // Trace actual acoustic beat onsets with a small continuous correction.
        if(at>=s.start-.012&&(!out.length||at-out[out.length-1]>.14))out.push(round(Math.max(s.start,at)));
        t+=p1+(hit?clamp(at-t,-p1*.20,p1*.20)*.65:0);
      }
    }
    return out;
  }
  async function analyzeCore(samples,sr,{onProgress,signal}={}){
    if(!samples?.length||!sr)throw Error('沒有音訊可分析');
    const scan=makeScanner(samples,sr);
    while(!scan.done()){
      if(signal?.aborted)throw abort();
      const n=scan.step(1200);onProgress?.(clamp(.68*n/Math.max(1,scan.F),0,.68));await pause();
    }
    if(signal?.aborted)throw abort();
    const f=scan.finish(),duration=f.duration;
    if(f.quiet||f.peaks.length<4){onProgress?.(1);return {...empty(duration),sections:[normalizeSection({...empty(duration),start:0},duration)]}};
    const win=Math.min(duration,12),step=3.6,centers=[];
    if(duration<=win)centers.push(duration/2);else{
      for(let c=win/2;c<duration-win/2+.001;c+=step)centers.push(c);
      const last=duration-win/2;if(last-centers[centers.length-1]>.5)centers.push(last)
    }
    const windows=[];
    for(let i=0;i<centers.length;i++){
      if(signal?.aborted)throw abort();
      const c=centers[i],a=Math.max(0,c-win/2),b=Math.min(duration,c+win/2);
      windows.push({...estimateWindow(f,a,b),center:c,start:a,end:b});
      onProgress?.(.68+.28*(i+1)/centers.length);
      if(i%3===0)await pause();
    }
    const sections=windowSections(windows,duration),beats=trackBeats(f,sections,windows);
    const good=sections.filter(s=>s.bpm),main=good.reduce((a,b)=>!a||b.end-b.start>a.end-a.start?b:a,null)||empty(duration);
    onProgress?.(1);
    return {bpm:main.bpm,meter:main.meter,unit:main.unit,key:null,confidence:main.confidence,meterConfidence:main.meterConfidence,anchor:main.anchor,beats,sections,duration:round(duration)};
  }
  function analyzeTrack(samples,sampleRate,options={}){
    // Dedicated worker for complete analysis. Use structured clone without
    // transferring caller-owned buffers; decoded audio remains playable.
    if(options.signal?.aborted)return Promise.reject(abort());
    if(WORKER_URL&&typeof Worker!=='undefined'){
      try{
        const w=new Worker(WORKER_URL);
        return new Promise((resolve,reject)=>{
          let done=false;
          const finish=(fn,x)=>{if(done)return;done=true;options.signal?.removeEventListener('abort',stop);w.terminate();fn(x)};
          const stop=()=>finish(reject,abort());
          w.onmessage=e=>{const d=e.data;if(d?.type==='track-progress')options.onProgress?.(d.progress);else if(d?.type==='track-result')finish(resolve,d.result);else if(d?.type==='track-error')finish(reject,Error(d.error))};
          w.onerror=()=>{if(done)return;done=true;options.signal?.removeEventListener('abort',stop);w.terminate();analyzeCore(samples,sampleRate,options).then(resolve,reject)};
          options.signal?.addEventListener('abort',stop,{once:true});
          try{w.postMessage({type:'track-v2',samples,sampleRate})}catch(e){finish(reject,e)}
        });
      }catch{}
    }
    return analyzeCore(samples,sampleRate,options);
  }
  const API={estimate,analyzeTrack};
  G.RhythmAnalysis=API;
  if(typeof module!=='undefined'&&module.exports)module.exports=API;
  if(typeof document==='undefined'&&typeof G.addEventListener==='function'&&typeof G.postMessage==='function'){
    G.addEventListener('message',async e=>{const d=e.data;if(d?.type!=='track-v2')return;
      try{const result=await analyzeCore(d.samples,d.sampleRate,{onProgress:progress=>G.postMessage({type:'track-progress',progress})});G.postMessage({type:'track-result',result})}
      catch(err){G.postMessage({type:'track-error',error:String(err?.message||err)})}
    })
  }
})(globalThis);
