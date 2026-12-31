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
  const LEAD=.005; // seconds; measured on synthesized pulses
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
  /* The same recording, only louder or softer, must give the same answer: the loudest moments are brought to one
     level first, unless that would lift the hiss in the background out of the way it is compressed (LOUD, HISS). */
  const LOUD=.9,HISS=.05;
  function scale(x,hop,re,im){
    const n=Math.floor(x.length/hop);let top=0;for(let i=0;i<x.length;i++)top=Math.max(top,Math.abs(x[i]));if(!(top>1e-6))return 1.6;
    const mags=[],step=Math.max(1,Math.floor(n/160));for(let i=1;i<n-1;i+=step){
      for(let k=0;k<N;k++){const j=i*hop+k-(N>>1);re[k]=(j>=0&&j<x.length?x[j]:0)*table[k];im[k]=0}
      fft(re,im);for(let k=8;k<N/2;k+=5)mags.push(Math.hypot(re[k],im[k]))}
    mags.sort((a,b)=>a-b);const hiss=mags[mags.length>>1]||0;return Math.min(LOUD/top,HISS/(hiss||1e-9));
  }
  function makeScanner(samples,sampleRate){
    const d=downsample(samples,sampleRate),x=d.x,sr=d.sr,hop=Math.max(1,Math.round(sr*.010)),fps=sr/hop,F=Math.max(0,Math.ceil(x.length/hop)),flux=new Float32Array(F),accent=new Float32Array(F),low=new Float32Array(F),rms=new Float32Array(F);
    const re=new Float32Array(N),im=new Float32Array(N),last=new Float32Array(N/2);
    const gain=scale(x,hop,re,im);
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
            const mag=Math.sqrt(re[k]*re[k]+im[k]*im[k]),v=Math.log1p(mag*gain),dd=Math.max(0,v-last[k]);
            diff+=dd;if(k*sr/N<260)lo+=dd;
            last[k]=v;
          }
          flux[f]=diff;
          accent[f]=diff+2*lo;low[f]=lo;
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
        const baseline=i=>{const l=Math.max(0,i-Math.round(fps*.25)),r=Math.min(F,i+Math.round(fps*.25)+1);return (pref[r]-pref[l])/(r-l)};
        for(let i=0;i<F;i++){const b=baseline(i);novelty[i]=Math.max(0,flux[i]-.58*b);aNovel[i]=Math.max(0,accent[i]-.40*b)}
        const r=Math.max(1,Math.round(fps*.032));
        for(let i=0;i<F;i++){
          const v=novelty[i];if(v<Math.max(.015,avg*.13))continue;
          let isPeak=true;for(let j=Math.max(0,i-r);j<=Math.min(F-1,i+r);j++)if(novelty[j]>v||(novelty[j]===v&&j<i)){isPeak=false;break}
          if(!isPeak)continue;
          let lo=0,loud=0;for(let j=Math.max(0,i-2);j<=Math.min(F-1,i+3);j++){lo=Math.max(lo,low[j]);loud=Math.max(loud,rms[j])}
          // place the peak between the 10 ms frames; the constant removes the detector's own lead
          const l=novelty[i-1]||0,n=novelty[i+1]||0,bend=l-2*v+n,shift=bend<0?clamp(.5*(l-n)/bend,-.5,.5):0;
          const p={t:Math.max(0,(i+shift)/fps+LEAD),amp:Math.max(.001,aNovel[i]),strength:v,rms:rms[i],low:lo,loud,rise:flux[i]/(baseline(i)||1e-9)};
          // Avoid duplicate spectral transients within one acoustic attack.
          const lastp=peaks[peaks.length-1];if(lastp&&p.t-lastp.t<.065){if(p.strength>lastp.strength)peaks[peaks.length-1]=p}else peaks.push(p);
        }
        return {peaks,fps,onset:onsets(novelty),level:Float32Array.from(rms,v=>Math.log(v+1e-5)),duration:samples.length/sampleRate,silences:quietSpans(rms,fps,Math.sqrt(total/Math.max(1,F))),quiet:peak<.0015||Math.sqrt(total/Math.max(1,F))<.00015,signalRms:Math.sqrt(total/Math.max(1,F))};
      }
    }
  }
  /* How much new sound starts around each moment (about 80 ms wide, so that swelling notes count as well), summed up */
  function onsets(novelty){
    const n=novelty.length,own=new Float32Array(n),sum=new Float64Array(n+1);let all=0;
    for(let i=0;i<n;i++){let v=0;for(let d=-4;d<=4;d++)v+=(5-Math.abs(d))*(novelty[i+d]||0);all+=own[i]=v/25}
    const m=all/Math.max(1,n)||1;for(let i=0;i<n;i++)sum[i+1]=sum[i]+Math.sqrt(own[i]/m);return sum;
  }
  /* Pauses of 4 s and more: nothing can be observed there. Hiss counts as a pause too: far
     below the music and even, while soft playing still rises and falls. */
  function quietSpans(rms,fps,level){
    const out=[],floor=Math.max(.0004,level*.05),limit=Math.max(floor,level*.15);let from=-1;
    const still=(a,b)=>{const s=Array.from(rms.subarray(a,b)).sort((x,y)=>x-y),at=q=>s[Math.floor((s.length-1)*q)];return at(.98)<floor||at(.98)<at(.2)*1.8};
    for(let i=0;i<=rms.length;i++){const q=i<rms.length&&rms[i]<limit;if(q&&from<0)from=i;
      if(!q&&from>=0){const skip=Math.min(Math.round(fps*.3),i-from);if((i-from)/fps>=4&&still(from+skip,i-Math.min(5,i-from-skip)))out.push([from/fps,i/fps]);from=-1}}
    // Louder hiss: the background between the beats goes on alone. It is almost perfectly even; any beat would stand out.
    const all=Array.from(rms).sort((x,y)=>x-y),under=(all[Math.floor((all.length-1)*.2)]||0)*1.35;
    if(under>limit)for(let i=0,from=-1;i<=rms.length;i++){const q=i<rms.length&&rms[i]<under;if(q&&from<0)from=i;
      if(!q&&from>=0){const a=from,b=i;from=-1;if((b-a)/fps<4||out.some(([x,y])=>x<b/fps&&y>a/fps))continue;
        const s=Array.from(rms.subarray(a+Math.round(fps*.3),b-5)).sort((x,y)=>x-y);if(s[Math.floor((s.length-1)*.995)]<s[Math.floor(s.length*.2)]*1.35)out.push([a/fps,b/fps])}}
    return out.sort((x,y)=>x[0]-y[0]);
  }
  const firstFrom=(p,t)=>{let lo=0,hi=p.length;while(lo<hi){const m=(lo+hi)>>1;if(p[m].t<t)lo=m+1;else hi=m}return lo};
  function peaksIn(features,start,end){
    const p=features.peaks,first=firstFrom(p,start);let lo=first;while(lo<p.length&&p[lo].t<end)lo++;return p.slice(first,lo);
  }
  function nearPeak(peaks,t,tol){
    let best=null,bv=-1;
    for(let j=firstFrom(peaks,t-tol);j<peaks.length&&peaks[j].t<=t+tol;j++){const p=peaks[j],dist=Math.abs(p.t-t),v=p.w*(1-.62*dist/tol);if(v>bv){bv=v;best=p}}
    return best;
  }
  function buildGrid(p,start,end,period,phase){
    const t0=phase+Math.ceil((start-phase)/period)*period,out=[];
    let n=0;for(let t=t0;t<end-.025&&n<5000;t=t0+(++n)*period){
      const k=nearPeak(p,t,Math.min(.105,period*.22));
      out.push({t:k?.t??t,amp:k?.w??0,ideal:t});
    }return out
  }
  /* ---- meter: which repeating accent cycle explains the beats best? ----
     Every beat carries three independent measurements (attack, bass, loudness).
     A cycle of k beats is a model with k averages; longer cycles always fit a
     little better, so each pays a penalty for its extra averages (BIC). */
  const FEATURES=3,FLOOR=.02;
  // small musical prior, in the same units as the fit: odd or bare two-beat cycles need a bit more evidence
  const PRIOR={2:2.5,5:3,6:3,7:4,8:4,9:4,12:4},COMPOUND={4:3};
  function beatTable(times,peaks,period){
    const n=times.length,tol=Math.min(.09,period*.2),raw=[new Float64Array(n),new Float64Array(n),new Float64Array(n)];
    const list=peaks.map(p=>p.w==null?{...p,w:p.amp}:p);
    for(let i=0;i<n;i++){const p=nearPeak(list,times[i],tol);if(p){raw[0][i]=p.strength;raw[1][i]=p.low;raw[2][i]=p.loud}}
    const x=raw.map(a=>{const m=mean([...a])||1;return a.map(v=>Math.min(4,v/m))});
    return {n,x,sums:new Map()};
  }
  // prefix sums per residue make any stretch of beats cost O(k)
  function cycleCost(tab,k,a,b){
    let s=tab.sums.get(k);
    if(!s){s=tab.x.map(v=>{const p=new Float64Array(tab.n+k);for(let i=0;i<tab.n;i++)p[i+k]=p[i]+v[i];return p});
      if(!tab.sq){tab.sq=tab.x.map(v=>{const p=new Float64Array(tab.n+1);for(let i=0;i<tab.n;i++)p[i+1]=p[i]+v[i]*v[i];return p})}
      tab.sums.set(k,s)}
    const n=b-a,profile=[];let logs=0;const rss=[];
    for(let f=0;f<FEATURES;f++){
      let left=tab.sq[f][b]-tab.sq[f][a];const pr=new Array(k).fill(0);
      for(let j=0;j<k;j++){const first=a+j;if(first>=b)continue;const c=Math.floor((b-1-first)/k)+1,sum=s[f][first+(c-1)*k+k]-s[f][first];pr[j]=sum/c;left-=sum*sum/c}
      const v=Math.max(0,left)/n;rss.push(v);logs+=Math.log(v+FLOOR);profile.push(pr);
    }
    return {k,rss,profile,cost:n*logs/FEATURES+k*Math.log(n)*.85};
  }
  const cyclesFor=(bpm,fine)=>fine&&bpm>=130?[2,3,4,5,6,7,8,9,12]:[2,3,4,5,6,7];
  function bestCycle(tab,a,b,cycles,prior=PRIOR){
    const n=b-a,flat=cycleCost(tab,1,a,b),all=cycles.filter(k=>n>=k*2.4).map(k=>{const c=cycleCost(tab,k,a,b);c.cost+=prior[k]||0;return c}).sort((x,y)=>x.cost-y.cost);
    const top=all[0];
    if(!top||flat.cost-top.cost<4)return {k:0,cost:flat.cost,confidence:0,phase:0};
    // a multiple of the winner (3 -> 6) is the same accent pattern, not a rival; 2 -> 4 is a real question
    const rival=Math.min(flat.cost,...all.slice(1).filter(x=>x.k%top.k||top.k===2&&x.k===4).map(x=>x.cost)),margin=rival-top.cost;
    // share of the accent variation this cycle accounts for, best feature first
    const shares=top.rss.map((v,f)=>1-(v+FLOOR)/(flat.rss[f]+FLOOR)).sort((x,y)=>y-x),explained=(shares[0]+shares[1])/2;
    const confidence=clamp(explained,0,1)*(1-Math.exp(-margin/8))*clamp((n/top.k-1)/3,0,1);
    const [A,L,E]=top.profile,weight=A.map((_,j)=>A[j]+1.4*L[j]+E[j]);
    let phase=0;for(let j=1;j<top.k;j++)if(weight[j]>weight[phase]+1e-9)phase=j;
    const backbeat=top.k===2&&A[1-phase]>=A[phase]*.9;
    return {k:top.k,cost:top.cost,confidence,phase,weight,backbeat};
  }
  function tripletShare(times,peaks){
    let tri=0,bin=0,c=0,both=0;const list=peaks.map(p=>p.w==null?{...p,w:p.amp}:p);
    const m=mean(times.map((t,i)=>nearPeak(list,t,.07)?.w||0));
    for(let i=0;i<times.length-1;i++){const t=times[i],dt=times[i+1]-t;if(dt<.24||dt>3)continue;const tol=Math.min(.055,dt*.10);
      const a=nearPeak(list,t+dt/3,tol)?.w||0,b=nearPeak(list,t+2*dt/3,tol)?.w||0;
      tri+=(a+b)/2;bin+=nearPeak(list,t+dt/2,tol)?.w||0;if(a>m*.045&&b>m*.045)both++;c++}
    return c>=5&&both/c>=.4&&tri/c>m*.05&&tri>1.6*bin?clamp((tri-bin)/(tri+bin+1e-6)*both/c,0,1):0;
  }
  /* Turn a cycle into notation. group>1 means the detected pulses were subdivisions. */
  function notate(cy,bpm,triplet){
    const out=(meter,unit,confidence,group=1)=>({meter,unit,meterConfidence:round(clamp(confidence,0,.98)),phase:cy.phase||0,group});
    const k=cy.k,c=cy.confidence;
    if(!k)return triplet>.5?out('6/8','dq',.2):out('4/4','q',0);
    if(triplet&&[2,3,4].includes(k))return out(k*3+'/8','dq',Math.min(c,.4+.6*triplet));
    if([6,9,12].includes(k)&&bpm/3>=38){
      // strongest beats every third pulse: the felt beat is the dotted quarter
      const w=cy.weight,at=j=>w[mod(cy.phase+j,k)],mid=[],rest=[];for(let j=1;j<k;j++)(j%3?rest:mid).push(at(j));
      if(Math.min(...mid)>mean(rest)*1.12)return out(k+'/8','dq',c,3);
      if(k===6&&bpm>=130&&Math.min(at(2),at(4))>Math.max(at(1),at(3),at(5)))return out('3/4','q',c,2);
    }
    if(k===8)return out('4/4','q',c*.8,2);
    if(k===12||k===9)return out('3/4','q',c*.4);
    // A plain strong/weak alternation cannot tell 2/4 from 4/4. Bass on one beat
    // and a louder hit on the other is a drum-kit backbeat, written as 4/4.
    if(k===2)return cy.backbeat?out('4/4','q',Math.min(c,.35)):out('2/4','q',Math.min(c,.5));
    return out(k+'/4','q',c);
  }
  /* Meter of one stretch of beats. If the pulses turn out to be subdivisions, fit the
     felt beats again: 12/8 against 6/8 is a question about four beats, not twelve. */
  function readMeter(times,peaks,cy,bpm){
    const tri=tripletShare(times,peaks);
    // Counted twice too fast: every other beat is empty (or the bar has eight of them) and the remaining
    // ones each hold a triplet
    if([2,4,8].includes(cy.k)&&tri<.3){
      let on=0,off=0;cy.weight.forEach((w,j)=>{if(mod(j-cy.phase,2))off+=w;else on+=w});
      const odd=cy.phase%2,felt=times.filter((_,i)=>i%2===odd),t=felt.length>=6&&(cy.k===8||off<on*.2)?tripletShare(felt,peaks):0;
      if(t>.5){const c=bestCycle(beatTable(felt,peaks,120/bpm),0,felt.length,[2,3,4],COMPOUND),m=notate(c,bpm/2,t);return {...m,group:2,phase:odd+m.phase*2}}
    }
    // six, eight, nine or twelve beats that each hold a triplet are several bars of a compound meter
    const first=notate(tri>.3&&cy.k>4?{...cy,k:0}:cy,bpm,tri);
    if(first.group<2&&first.unit==='dq'){const c=bestCycle(beatTable(times,peaks,60/bpm),0,times.length,[2,3,4],COMPOUND);return c.k?notate(c,bpm,tripletShare(times,peaks)):first}
    if(first.group<2)return first;
    const start=mod(cy.phase,first.group),felt=times.filter((_,i)=>mod(i-start,first.group)===0);
    if(felt.length<6)return first;
    const tab=beatTable(felt,peaks,60/bpm*first.group),again=bestCycle(tab,0,felt.length,first.unit==='dq'?[2,3,4]:[2,3,4,5,6,7],first.unit==='dq'?COMPOUND:PRIOR);
    if(!again.k)return first;
    const m=notate(again,bpm/first.group,first.unit==='dq'?1:0);
    return {...m,group:first.group,phase:start+again.phase*first.group,meterConfidence:round(Math.min(m.meterConfidence,.98))};
  }
  /* 6/8 counted in quarters looks like 3/4 (12/8 like 6/4) at 1.5 times the speed: same bar, same first
     beat. The second felt beat of 6/8 then falls between beats 2 and 3, and is louder. */
  function isHemiola(times,peaks,m){
    if(!['3/4','6/4'].includes(m.meter)||m.group>1||times.length<9)return false;
    const list=peaks.map(p=>p.w==null?{...p,w:p.amp}:p),at=t=>{const p=nearPeak(list,t,.05);return p?p.strength+p.loud*loudScale:0};
    const loudScale=mean(peaks.map(p=>p.strength))/(mean(peaks.map(p=>p.loud))||1);let mid=0,rest=0,c=0,hits=0;
    for(let i=m.phase;i+3<times.length;i+=3){const x=at((times[i+1]+times[i+2])/2);mid+=x;rest+=(at(times[i+1])+at(times[i+2]))/2;if(x)hits++;c++}
    return c>=2&&hits/c>=.75&&mid>rest*1.12;
  }
  function meterOf(grid,peaks,period){
    const times=grid.map(g=>g.t),bpm=60/period;if(times.length<4)return {meter:'4/4',unit:'q',meterConfidence:0,phase:0,group:1};
    return readMeter(times,peaks,bestCycle(beatTable(times,peaks,period),0,times.length,cyclesFor(bpm,true)),bpm);
  }
  /* How loud the ordinary beats are, and what sounds halfway between them. */
  function between(grid,p){
    p=p.map(q=>q.w==null?{...q,w:q.amp}:q);
    const on=[],off=[],hit=[],mid=[];let c=0;
    for(let i=0;i<grid.length-1;i++){const t=grid[i].t,dt=grid[i+1].t-t;const o=nearPeak(p,t,.06);on.push(o?.loud||0);hit.push(o?.strength||0);const m=nearPeak(p,t+dt/2,Math.min(.05,dt*.1));c++;if(m)off.push(m.loud),mid.push(m.strength)}
    on.sort((a,b)=>a-b);return {onLoud:on[Math.floor(on.length*.25)]||0,offLoud:med(off),edge:med(mid)/(hit.sort((a,b)=>a-b)[Math.floor(hit.length*.25)]||1),offRate:c?off.length/c:0};
  }
  /* Is there a beat at all? Hiss, hum and a murmuring crowd are full of tiny peaks, and some grid always fits
     them a little. Real beats stand out: attacks well above what surrounds them, or, when the music is
     nearly drowned, at least much more going on at the beats than at the other places between them.
     Soft attacks do neither, but the loudness still rises and falls the same way in every beat. */
  function beatless(f,p,beats,period,start,duration){
    const own=p.filter(q=>q.t>.1);if(scattered(f,own,beats,period,start,start+duration))return 'scattered';
    const rises=own.map(q=>q.rise).sort((x,y)=>y-x);if((rises[3]||0)>=3||even(f,beats,period,start,start+duration))return false;
    // a short stretch fits some grid by chance more easily
    return standOut(own,beats,period)<2.5+.25*Math.max(0,12-duration);
  }
  /* Knocks, speech, a wavering tone: clear sounds, but at any moment. A grid fitted to them has no more of the clearest
     sounds on its beats than elsewhere, and nothing comes back from beat to beat. Music has at least one of the two. */
  function scattered(f,own,beats,period,a,b){
    const clear=[...own].sort((x,y)=>y.rise-x.rise).slice(0,Math.max(6,beats.length)),tol=Math.min(.05,period*.12);
    if(!clear.length||clear.filter(q=>beats.some(t=>Math.abs(t-q.t)<tol)).length>=clear.length*.6)return false;
    const again=bpm=>(fold(f,a,b,bpm,0,-1)?.same||0)>=.3;
    return !(again(60/period)||again(30/period)||laid(f,beats,period,a,b).same>=.3||laid(f,beats,period,a,b,2).same>=.3);
  }
  /* The loudness, cut into beats (12 steps each) and laid on top of each other. same: 1 when every beat rises and
     falls alike, about 0 when nothing comes back; noise stays below .5. */
  const EVEN=.6,STEPS=12;
  // in pairs too: slow notes are easily counted twice as fast, with a sound on every other beat only
  const even=(f,beats,period,a,b)=>laid(f,beats,period,a,b).same>EVEN||laid(f,beats,period,a,b,2).same>EVEN;
  function laid(f,beats,period,start,end,by=1){
    let sx=0,sy=0,sxx=0,sxy=0,c=0;for(const t of beats){const k=Math.round((t-beats[0])/period);sx+=k;sy+=t;sxx+=k*k;sxy+=k*t;c++}
    const den=c*sxx-sx*sx,beat=den?(c*sxy-sx*sy)/den:period,first=c?(sy-beat*sx)/c:start,step=beat*by,rows=[],none={same:0,step,first,row:()=>null};
    if(!(step>.15&&step<6))return none;
    const row=n=>{const out=[];let sum=0;if(first+n*step<0||first+(n+1)*step>f.duration)return null;
      for(let k=0;k<STEPS;k++){const a=Math.round((first+(n+k/STEPS)*step)*f.fps),b=Math.max(a+1,Math.round((first+(n+(k+1)/STEPS)*step)*f.fps));let s=0;for(let i=a;i<b;i++)s+=f.level[Math.min(i,f.level.length-1)];out.push(s/=b-a);sum+=s}
      return out.map(x=>x-sum/STEPS)};
    for(let n=Math.ceil((start-first)/step-1e-6);first+(n+1)*step<=end+1e-6;n++){const x=row(n);if(x)rows.push(x)}
    const n=rows.length;if(n<4)return none;
    let all=0,kept=0;const shape=[];for(let k=0;k<STEPS;k++){let m=0;for(const x of rows){m+=x[k];all+=x[k]*x[k]}shape.push(m/n);kept+=m*m/n}
    return {same:all?(n*kept/all-1)/(n-1):0,step,first,row,shape};
  }
  /* How far the beats of a window go on past from, in one direction, until two in a row are missing. */
  function carriesOn(f,w,from,dir){
    if(!w.bpm)return null;const l=laid(f,w.beats,60/w.bpm,w.start,w.end);if(l.same<.3||!l.shape)return null;
    let last=null,miss=0;for(let n=Math.floor((from-l.first)/l.step);miss<2;n+=dir){const x=l.row(n);if(!x)break;
      let xy=0,xx=0,yy=0;for(let k=0;k<STEPS;k++){xy+=x[k]*l.shape[k];xx+=x[k]*x[k];yy+=l.shape[k]*l.shape[k]}
      if(xy/Math.sqrt(xx*yy||1)>.7){last=l.first+(n+(dir>0?1:0))*l.step;miss=0}else miss++}
    return last;
  }
  /* How much more there is at the beats than at the quieter places between them. About 1 for noise. */
  function standOut(own,beats,period){
    const at=t=>{let v=1;for(let j=firstFrom(own,t-.035);j<own.length&&own[j].t<=t+.035;j++)v=Math.max(v,own[j].rise);return Math.min(3,v-1)};
    const level=k=>mean(beats.map(t=>at(t+k*period/12))),rest=[];for(let k=1;k<12;k++)rest.push(level(k));rest.sort((x,y)=>x-y);
    return level(0)/(mean(rest.slice(2,5))+.1);
  }
  /* Slow music. A window of attacks is easily counted two, three or four times too fast, because some small sound
     always lies near every point of a dense grid. Here the question is turned round: what is the fastest beat
     that has a new sound every time and next to nothing new in between? */
  const SLOW=72,CELLS=20;
  /* The new sounds of a stretch, cut into beats and laid on top of each other. drift: the last beat is that much longer.
     same: does every beat look alike? hits: how many beats have a sound; between: the most that happens elsewhere. */
  let sheet=new Float64Array(0);const shape=new Float64Array(CELLS); // used again on every call: there are thousands of them
  function fold(f,from,to,bpm,drift=0,least=.4){
    const E=f.onset,at=t=>E[clamp(Math.round(t*f.fps),0,E.length-1)],step=60/bpm,n=Math.floor((to-from)/step);if(n<4)return null;
    shape.fill(0);if(sheet.length<n*CELLS)sheet=new Float64Array(n*CELLS*2);const row=sheet;let all=0,t=from+((to-from)-n*step)/2;const t0=t;
    for(let i=0,o=0;i<n;i++,o+=CELLS){const own=step*(1+drift*((i+.5)/n-.5));let s=0,x=at(t);for(let k=0;k<CELLS;k++){const y=at(t+(k+1)/CELLS*own);row[o+k]=y-x;s+=y-x;x=y}t+=own;
      for(let k=0;k<CELLS;k++){const v=row[o+k]-=s/CELLS;shape[k]+=v/n;all+=v*v}}
    let kept=0;for(const v of shape)kept+=v*v*n;const same=all?(n*kept/all-1)/(n-1):0;if(same<least)return null;
    const near=(a,k)=>a[mod(k-1,CELLS)]+a[mod(k,CELLS)]+a[mod(k+1,CELLS)];let top=0;for(let k=1;k<CELLS;k++)if(near(shape,k)>near(shape,top))top=k;
    const floor=[...shape.keys()].map(k=>near(shape,k)).sort((x,y)=>x-y)[CELLS>>2],peak=near(shape,top)-floor;
    let between=0;for(let k=4;k<=CELLS-4;k++)between=Math.max(between,near(shape,top+k)-floor);
    let hits=0;for(let i=0;i<n;i++){const o=i*CELLS;if(row[o+mod(top-1,CELLS)]+row[o+top]+row[o+mod(top+1,CELLS)]-floor>peak*.35)hits++}
    const mid=Math.floor(n/2);let start=t0;for(let i=0;i<mid;i++)start+=step*(1+drift*((i+.5)/n-.5));
    return {bpm,same,between:between/peak,hits:hits/n,phase:start+(top+.5)/CELLS*step,drift,n,from,to};
  }
  // does the loudness come back with the same beat? In noise it does not.
  function alike(f,z){const step=60/z.bpm,own=[];for(let k=Math.ceil((z.from-z.phase)/step);z.phase+k*step<z.to;k++)own.push(z.phase+k*step);return Math.max(0,laid(f,own,step,z.from,z.to).same)}
  // a quick grid with a sound on every one of its beats is no slow beat counted too fast
  const everyBeat=(f,from,to,bpm)=>{const z=fold(f,from,to,bpm,0,.3);return !!z&&z.hits>=.8};
  /* Some small sound near every point of a grid is not yet a beat. Unless the beats look alike, the tempo is a guess. */
  const vague=(f,from,to,bpm)=>{const m=(from+to)/2,a=Math.max(from,m-12),b=Math.min(to,m+12),z=fold(f,a,b,bpm,0,-1);return !!z&&!(z.same>=.3&&z.hits>=.7)&&!(fold(f,a,Math.min(b,a+10),bpm,0,.3)?.hits>=.7)};
  /* Every other beat clearly stronger: half the speed fits as well (slow music with some eighth notes in it). */
  function maybeHalf(f,from,to,bpm){
    const m=(from+to)/2,a=Math.max(from,m-12),b=Math.min(to,m+12);if(bpm<76||bpm>170)return false;
    const z=fold(f,a,b,bpm/2,0,.3),own=fold(f,a,b,bpm,0,-1);return !!z&&!!own&&z.hits>=.85&&z.between<.7&&own.hits<.85&&z.same>own.same*1.25;
  }
  function slowBeat(f,from,to){
    from=Math.max(0,from);to=Math.min(f.duration-.05,to);let best=null;if(to-from<9)return null;
    for(let bpm=20;bpm<SLOW;bpm*=1.004){const z=fold(f,from,to,bpm);if(z&&z.between<.35&&z.hits>=.8&&(!best||z.same>best.same*(bpm>best.bpm*1.3?.75:1)))best=z}
    if(best)best.level=alike(f,best);return best;
  }
  /* The same beat as next door? One tempo is asked for, a little faster or slower at most, so much less evidence will do
     than for finding a tempo out of nothing. */
  function goesWith(f,from,to,bpm){
    from=Math.max(0,from);to=Math.min(f.duration-.05,to);let best=null;
    for(let q=.93;q<=1.071;q+=.01)for(const drift of [0,-.08,.08,-.16,.16]){const z=fold(f,from,to,bpm*q,drift,.25);if(z&&(!best||z.same-Math.abs(drift)*.3>best.same-Math.abs(best.drift)*.3))best=z}
    if(best)best.level=alike(f,best);return best;
  }
  function estimateWindow(features,start=0,end=features.duration,wide=[start,end],known=null){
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
    const slow=known||slowBeat(features,...wide)||slowBeat(features,start,end);
    // attacks that already sit neatly on a quicker grid are that grid; otherwise the slow beat explains them better
    const noise=!best||best.grid.length<3||beatless(features,p,best.grid.map(b=>b.t),best.t,start,duration);
    // (a grid that fell only for its scattered sounds: the slow beat behind them counts as behind any other grid, if it truly swells and fades; hiss does not)
    // One new sound per slow beat, always the same way and next to nothing in between: that is the beat, however well its half or third fits.
    const plain=()=>slow.same>.8&&slow.level>.9&&slow.between<.25&&slow.hits>=.95;
    const behind=()=>60/slow.bpm>best.t*1.3&&(plain()||best.concentration<.55&&!everyBeat(features,start,end,60/best.t));
    if(slow&&(known||noise?slow.same+slow.level>1||noise==='scattered'&&slow.level>.28&&behind():behind())){const t=60/slow.bpm,shift=start+mod(slow.phase-start,t),grid=buildGrid(p,start,end,t,shift);
      best={t,grid,shift,coverage:slow.hits,concentration:clamp(slow.same,0,1),merit:0,slow}}
    if(!best||best.grid.length<3)return empty(duration);
    // Refine pulse spacing using matched actual events. A local fit improves
    // integer/fractional BPM without claiming precise tempo in an unstable window.
    const g=best.grid;let sx=0,sy=0,sxx=0,sxy=0,c=0;
    for(let i=0;i<g.length;i++)if(g[i].amp>.15){sx+=i;sy+=g[i].t;sxx+=i*i;sxy+=i*g[i].t;c++}
    const den=c*sxx-sx*sx;let period=best.t;
    if(c>=4&&den>0){const q=(c*sxy-sx*sy)/den;if(Math.abs(q/period-1)<.045)period=q}
    // a slow beat may have been found with what was heard before the window: those beats are evidence too
    const heard=Math.max(g.length,best.slow?.n||0),confidence=round(clamp((.52*best.coverage+.48*best.concentration)*Math.min(1,(heard-1)/7),0,g.length<5&&heard>g.length?.5:1)),read=meterOf(g,p,period);
    let mt=read,beatsAt=g;
    if(isHemiola(g.map(b=>b.t),p,read)){const q=period*1.5,grid=buildGrid(p,start,end,q,g[read.phase].t),m=meterOf(grid,p,q);if(m.unit==='dq'){mt=m;beatsAt=grid;period=q}}
    if(confidence<.18)return empty(duration);
    if(!best.slow&&beatless(features,p,beatsAt.map(b=>b.t),period,start,duration))return {...empty(duration),beatless:true};
    if(best.slow)mt={...mt,slow:true};
    const anchor=beatsAt[Math.min(mt.phase,beatsAt.length-1)]?.t??beatsAt[0]?.t??start;
    // attacks per second, ignoring the small peaks that hiss and room noise add
    const loudest=raw.map(q=>q.strength).sort((x,y)=>x-y)[Math.floor(raw.length*.9)]||0;
    const kept=mt.group>1?beatsAt.filter((_,i)=>mod(i-mt.phase,mt.group)===0):beatsAt;
    return {...(mt.slow?{slow:true}:{}),bpm:bpmRound(clamp(60/period/mt.group,20,300)),meter:mt.meter,unit:mt.unit,confidence,meterConfidence:mt.meterConfidence,anchor:round(anchor),beats:kept.map(b=>round(b.t)),duration,density:raw.filter(q=>q.strength>loudest*.3).length/duration,...between(kept,p)};
  }
  /* lead: that many seconds at the start only help to recognise a slow beat; times count from after them */
  function estimate(samples,sampleRate,{lead=0}={}){
    if(!samples||!samples.length||!Number.isFinite(sampleRate)||sampleRate<1000)return empty();
    const scan=makeScanner(samples,sampleRate);scan.step(Infinity);
    const f=scan.finish(),skip=lead>0&&f.duration-lead>=3?lead:0,all={...estimateWindow(f,skip,f.duration,[0,f.duration]),features:f};
    const e=skip?{...all,anchor:round(all.anchor-skip),beats:all.beats.map(t=>round(t-skip)).filter(t=>t>=0)}:all,bare=({features,...x})=>x;
    // sounds between the beats nearly as loud as the beats: say that twice the speed fits as well
    if(e.bpm&&!e.slow&&e.unit==='q'&&maybeHalf(f,skip,f.duration,e.bpm))return bare({...e,alt:bpmRound(e.bpm/2)});
    if(e.bpm&&!e.slow&&e.confidence>.5&&vague(f,skip,f.duration,e.bpm))e.confidence=.5;
    return bare(e.bpm&&!e.slow&&e.unit==='q'&&e.bpm*2<=300&&e.offRate>.8&&e.offLoud>e.onLoud*.55?{...e,alt:bpmRound(e.bpm*2)}:e);
  }

  function normalizeSection(s,end){
    return {start:round(s.start),end:round(end),bpm:s.bpm==null?null:bpmRound(s.bpm),meter:s.meter||'4/4',unit:s.unit||'q',confidence:round(s.confidence||0),meterConfidence:round(s.meterConfidence||0),anchor:round(s.anchor||s.start||0),...(s.silent?{silent:true,...(s.hush?{hush:true}:{})}:{}),...(s.guess?{guess:true}:{}),...(s.alt?{alt:bpmRound(s.alt)}:{})};
  }
  const speedDifferent=(a,b)=>!!a?.bpm&&!!b?.bpm&&Math.abs(a.bpm-b.bpm)>Math.max(3.5,a.bpm*.055);
  /* The same music can be counted at half, double, triplet... speed. Neighbouring
     windows that differ only by such a ratio while the number of attacks stays the
     same are one tempo; the level most windows agree on wins. */
  const LEVELS=[1,2,.5,3,1/3],CROSS=[1.5,2/3];
  const compound=w=>w.unit==='dq'&&w.meterConfidence>.2&&(w.edge<.25||w.offRate<.5);
  function unifyLevels(good,features){
    for(const w of good)w.raw=w.bpm;
    const flush=group=>{const vote=new Map();for(const g of group){const k=g.level.toFixed(3);vote.set(k,(vote.get(k)||0)+(g.w.slow?4*g.w.confidence:g.w.confidence*Math.exp(-.5*(Math.log2(g.w.bpm/106)/1.6)**2)))}
      const win=+[...vote].sort((a,b)=>b[1]-a[1])[0][0];
      // how busy the piece is wherever it was read at the winning speed, not only right here
      const speed=group.find(g=>Math.abs(g.level/win-1)<.02).w.raw,usual=med(good.filter(w=>Math.abs(w.raw/speed-1)<.03).map(w=>w.density));
      for(let i=0;i<group.length;){let j=i;while(j<group.length&&Math.abs(group[j].level/group[i].level-1)<.02)j++;
        const run=group.slice(i,j),q=win/group[i].level;i=j;if(Math.abs(q-1)<=.02)continue;
        // a misreading leaves the number of attacks alone; a real change of speed that
        // lasts brings about as many more (or fewer) attacks as beats
        const attacks=Math.log(med(run.map(g=>g.w.density))/usual),beats=Math.log(1/q);
        if(run.length>=3&&attacks/beats>.55)continue;
        // Twice as fast or half as fast, and the slower reading has triplets in its beats with nothing halfway:
        // the faster one would put a beat into those empty places, so both speeds are real
        const slow=q>1.9&&q<2.1?run.map(g=>g.w):q>.48&&q<.52?good.filter(w=>Math.abs(w.raw/speed-1)<.03):[];
        if(run.length>=3&&slow.filter(compound).length>slow.length/2)continue;
        for(const g of run){const v=g.w.bpm*q;if(v>=20&&v<=300)g.w.bpm=bpmRound(v)}}};
    // 3:2 misreadings only count as such when the old tempo comes straight back:
    // 80 to 120 BPM is also a perfectly ordinary tempo change
    for(let i=1;i<good.length;i++)for(const len of [1,2]){
      const a=good[i-1],back=good[i+len],run=good.slice(i,i+len);if(back?Math.abs(back.bpm/a.bpm-1)>.03:len>1||i+len!==good.length)continue;
      const l=CROSS.find(l=>run.every(w=>Math.abs(w.bpm/a.bpm/l-1)<.03));if(l&&(back||run[0].density/a.density<1.1))for(const w of run)w.bpm=bpmRound(w.bpm/l);
    }
    let group=[];
    for(const w of good){const prev=group.at(-1);
      if(prev){const as=list=>w.density/med(list.map(g=>g.w.density)),same=as(group),near=as(group.slice(-3)),ratio=w.bpm/prev.w.bpm;
        // twice the speed out of nowhere: compare with the music just before, triplets may have ended since
        const step=LEVELS.find(l=>Math.abs(ratio/l-1)<(l===1?.056:.03)&&(l===1?same>.65&&same<1.5:near>.8&&near<1.25));
        if(step){group.push({w,level:prev.level*step});continue}
        flush(group)}
      group=[{w,level:1}]}
    if(group.length)flush(group);
    // Double speed read as the old speed with something in between: subdivisions are
    // softer than beats, so sounds as loud as the earlier beats are beats themselves.
    for(let i=0;i<good.length;){let j=i+1;while(j<good.length&&Math.abs(good[j].bpm/good[j-1].bpm-1)<.03)j++;
      const part=good.slice(i,j);i=j;
      if(part.length<4||part[0].bpm>150||part.filter(w=>w.slow).length>=part.length/2)continue;
      let few=Infinity;for(let a=1;a<part.length;a++)few=Math.min(few,Math.max(part[a-1].density,part[a].density));
      const beat=med(part.filter(w=>w.density<few*1.25).map(w=>w.onLoud));
      // (a beat that now holds a triplet is busier as well, but no faster)
      const fast=part.map(w=>w.density>few*1.55&&!(compound(w)&&w.raw/w.bpm<1.5)&&(w.raw/w.bpm>1.5?w.onLoud>=beat*.75:w.offRate>.8&&w.offLoud>=beat*.75));
      for(let a=0;a<part.length;){if(!fast[a]){a++;continue}let b=a;while(b<part.length&&fast[b])b++;
        const run=part.slice(a,b);a=b;if(run.length<2)continue;
        // A chorus strumming loud eighths is just as busy. Only a bar that is itself twice
        // as short (3, 4, 5 or 7 of the fast beats) makes it a new speed.
        const s={start:run[0].center-3,end:run.at(-1).center+3,bpm:run[0].bpm*2};s.anchor=firstBeat(features,s);
        const times=trackBeats(features,[s],[]);if(times.length<12)continue;
        const cy=bestCycle(beatTable(times,peaksIn(features,s.start-.2,s.end+.2),60/s.bpm),0,times.length,[2,3,4,5,6,7,8,9,12]);
        if([3,4,5,7].includes(cy.k)&&cy.confidence>=.3)for(const w of run)w.bpm=bpmRound(w.bpm*2)}}
  }
  /* Between two tempos, put the boundary where switching from one beat grid to the
     other explains the attacks best. */
  function gridMiss(peaks,bpm,a,b){
    const period=60/bpm,own=peaks.filter(p=>p.t>=a&&p.t<b);if(!own.length)return null;
    let phase=0,bestV=-1;for(const q of own.slice(0,120)){let v=0;for(const p of own){const d=mod(p.t-q.t+period/2,period)-period/2;v+=p.amp*Math.exp(-.5*(d/.03)**2)}if(v>bestV){bestV=v;phase=q.t}}
    let div=1,least=Infinity;const miss=(t,d)=>{const s=period/d,x=mod(t-phase+s/2,s)-s/2;return Math.min(1,Math.abs(x)/Math.min(.07,s*.3))};
    for(const d of [1,2,3,4]){const m=own.reduce((s,p)=>s+miss(p.t,d),0)/own.length+.09*(d-1);if(m<least){least=m;div=d}}
    return t=>miss(t,div);
  }
  const clearPeaks=p=>{const top=p.map(q=>q.strength).sort((x,y)=>x-y)[Math.floor(p.length*.9)]||0;return p.filter(q=>q.strength>top*.3)};
  function refineBoundary(features,left,right,guess,from,to){
    const around=clearPeaks(peaksIn(features,Math.max(0,from-7),to+7)),lm=gridMiss(around,left.bpm,Math.max(left.start,from-6),from),rm=gridMiss(around,right.bpm,to,Math.min(right.end,to+6));
    const near=around.filter(p=>p.t>=from&&p.t<to);if(!lm||!rm||near.length<3)return guess;
    // At exactly double or half speed one grid fits both sides; the spacing of the attacks tells them apart.
    const ratio=right.bpm/left.bpm;
    if(Math.abs(ratio-2)<.12||Math.abs(ratio-.5)<.03){
      const gaps=around.slice(1).map((p,i)=>({t:around[i].t,d:p.t-around[i].t})),side=(x,y)=>med(gaps.filter(g=>g.t>=x&&g.t<y).map(g=>g.d));
      // beats or their subdivisions, as long as both sides are filled in the same way
      const PL=side(0,from),PR=side(to,Infinity);
      if(PL&&PR&&Math.abs(PL/PR/ratio-1)<.15){
        const l=g=>Math.min(1,Math.abs(Math.log2(g.d/PL))),q=g=>Math.min(1,Math.abs(Math.log2(g.d/PR))),in_=gaps.filter(g=>g.t>=from&&g.t<to);
        let c=in_.reduce((s,g)=>s+q(g),0),low=c,at=in_[0]?.t??guess;
        in_.forEach((g,i)=>{c+=l(g)-q(g);if(c<low-1e-6&&in_[i+1]){low=c;at=in_[i+1].t}});return at}}
    let cost=near.reduce((s,p)=>s+rm(p.t),0),best=cost,at=near[0].t;
    for(let i=0;i<near.length;i++){cost+=lm(near[i].t)-rm(near[i].t);const t=near[i+1]?.t;if(t!=null&&cost<best-.12){best=cost;at=t}}
    // the shared beat already belongs to the new tempo
    const i=near.findIndex(p=>p.t===at);if(i>0&&rm(near[i-1].t)<.25&&Math.abs(near[i].t-near[i-1].t-60/right.bpm)<.05)at=near[i-1].t;
    return at;
  }
  function tempoSections(windows,features,duration,begin=0){
    const good=windows.filter(w=>w.bpm!=null);
    if(!good.length)return [];
    unifyLevels(good,features);
    const sections=[];let current={...good[0],start:begin,samples:[good[0]]};
    const finish=(s,end)=>{const hits=s.samples.filter(x=>x.confidence>=.30),use=hits.length?hits:s.samples;s.end=end;s.bpm=med(use.map(x=>x.bpm));s.confidence=mean(use.map(x=>x.confidence));return s};
    for(let i=1;i<good.length;i++){
      const w=good[i],prev=good[i-1],following=good[i+1];
      const stable=!following||!speedDifferent(w,following)||Math.abs(w.bpm-current.bpm)>current.bpm*.14;
      if(speedDifferent(current,w)&&stable&&w.center-current.start>=4&&w.confidence>=.28){
        const b=clamp((prev.center+w.center)/2,current.start+.2,duration-.05);
        sections.push(finish(current,b));current={...w,start:b,samples:[w]};
      }else current.samples.push(w);
    }
    sections.push(finish(current,duration));
    // a sliver between two tempos is just the transition itself
    // (also when it was read in two ways, one after the other, or twice but less surely than its neighbours)
    const sliver=i=>{const s=sections[i];return i>0&&i<sections.length-1&&s.end-s.start<4.5&&(s.samples.length<2||s.confidence<Math.min(sections[i-1].confidence,sections[i+1].confidence)-.05)};
    const clean=after=>{for(let i=sections.length-2;i>0;i--){if(!sliver(i))continue;let a=i;while(sliver(a-1))a--;
      const m=(sections[a].start+sections[i].end)/2;sections[a-1].end=m;sections[i+1].start=m;sections.splice(a,i-a+1);i=a;after?.(a)}};
    const refine=i=>{const a=sections[i-1],b=sections[i];
      if(Math.abs(a.bpm/b.bpm-1)<.02)return;
      const g=b.start,at=refineBoundary(features,a,b,g,Math.max(a.start+3,g-6.5),Math.min(b.end-3,g+6.5));
      if(at>a.start+2&&at<b.end-2)a.end=b.start=at;
    };
    clean();
    for(let i=1;i<sections.length;i++)refine(i);
    // with exact boundaries, a transition may turn out to be that short
    clean(refine);
    return sections;
  }
  /* Best starting phase for a section's pulse, from its first seconds of attacks. */
  function firstBeat(features,s){
    const period=60/s.bpm,local=peaksIn(features,s.start-.03,Math.min(s.end,s.start+Math.max(8,period*10)));
    let at=s.start,best=-1;
    for(const q of local.slice(0,80)){let v=0;for(const p of local){const d=mod(p.t-q.t+period/2,period)-period/2,age=Math.exp(-(p.t-s.start)/10);v+=age*(p.amp+2*p.low)*Math.exp(-.5*(d/Math.min(.045,period*.1))**2)}if(v>best){best=v;at=q.t}}
    return at-Math.floor((at-s.start+.03)/period)*period;
  }
  function meterSections(s,times,peaks){
    const period=60/s.bpm,tab=beatTable(times,peaks,period),cycles=cyclesFor(s.bpm,true),cuts=[],ranked=peaks.map(p=>({...p,w:p.amp}));
    // beats after the last sound say nothing about the meter
    let n=times.length;while(n>8&&(!tab.x[0][n-1]||tab.x[2][n-1]<.3))n--;
    const split=(a,b,depth)=>{
      const least=10;let found=null;
      // the change inside x..y that explains the accents best, if it is worth a change at all
      const seek=(x,y,extra)=>{const whole=bestCycle(tab,x,y,cycles),price=3.5*Math.log(Math.max(2,y-x))+5+extra;let best=null;
        for(let i=x+least;i<=y-least;i++){
          // cheap prefix sums: every beat can be tried as the change point
          const l=bestCycle(tab,x,i,cycles),r=bestCycle(tab,i,y,cycles);
          if(!l.k||!r.k||l.k===r.k||Math.min(l.confidence,r.confidence)<.2)continue;
          // 2 against 4 is the same pattern at another length, so it has to be clearer
          const kin=l.k%r.k===0||r.k%l.k===0;if(kin&&(l.k>4||r.k>4||r.confidence+l.confidence<.7))continue;
          const cost=l.cost+r.cost+price+(kin?5:0);if(!best||cost<best.cost-1e-6)best={cost,i,l,r};
        }
        return best&&best.cost<whole.cost?{...best,gain:whole.cost-best.cost}:null};
      if(depth<12){found=seek(a,b,0);
        // 4/4 - 3/4 - 4/4 has no single good cut: look at shorter stretches as well
        if(!found&&b-a>36)for(let x=a;x<b-24;x+=12){const f=seek(x,Math.min(b,x+48),4);if(f&&(!found||f.gain>found.gain))found=f}}
      const best=found;
      if(!best)return cuts.push({a,b,cy:bestCycle(tab,a,b,cycles)});
      // start the new meter on one of its own downbeats, next to the change
      let i=best.i;const down=x=>mod(x-best.i-best.r.phase,best.r.k)===0;
      for(let d=0;d<best.r.k;d++){if(down(i+d)&&i+d<=b-6){i+=d;break}if(down(i-d)&&i-d>=a+6){i-=d;break}}
      split(a,i,depth+1);split(i,b,depth+1);
    };
    // subdivision first: straight eighths turning into triplets is a change of notation
    // even when the beats themselves keep the same accents
    // third: how loud the softer of the two triplet sounds is, next to its beat
    const third=times.map((t,i)=>{if(i+1>=n)return 0;const dt=times[i+1]-t,tol=Math.min(.055,dt*.1),own=nearPeak(ranked,t,.07)?.w;return own?Math.min(nearPeak(ranked,t+dt/3,tol)?.w||0,nearPeak(ranked,t+2*dt/3,tol)?.w||0)/own:0});
    // hiss finds faint thirds as well; next to the triplets that this piece really plays they do not count
    const played=third.filter(x=>x>.045).sort((x,y)=>x-y),faint=(played[Math.floor(played.length*.8)]||0)*.3;
    const kind=times.map((t,i)=>{if(i+1>=n||third[i]<faint)return 0;const dt=times[i+1]-t;if(dt<.24||dt>3)return 0;const tol=Math.min(.055,dt*.1),own=nearPeak(ranked,t,.07)?.w||0;
      return nearPeak(ranked,t+dt/3,tol)?.w>own*.045&&nearPeak(ranked,t+2*dt/3,tol)?.w>own*.045&&!(nearPeak(ranked,t+dt/2,tol*.7)?.w>own*.2)?1:0});
    // Best path between "straight" and "triplet" beats: any number of changes, there and back
    // included. A change costs as much as about three beats of contrary evidence.
    const edges=[0],sum=[0];for(let i=0;i<n;i++)sum.push(sum[i]+kind[i]);
    const SWITCH=6.5;let cost=[0,0];const from=[];
    for(let i=0;i<n;i++){const step=[0,1].map(k=>cost[k]<=cost[1-k]+SWITCH?k:1-k);from.push(step);cost=[0,1].map(k=>cost[step[k]]+(step[k]===k?0:SWITCH)+(kind[i]===k?0:2.2))}
    for(let i=n-1,k=cost[1]<cost[0]?1:0;i>0;i--){const p=from[i][k];if(p!==k)edges.splice(1,0,i);k=p}
    edges.push(n);
    // keep a change only between stretches of 10 beats and more that clearly differ, or 6 that leave no doubt:
    // played triplets are clearly heard on one side and missing on the other.
    const heard=e=>med(third.slice(edges[e],edges[e+1])),plain=e=>{const a=heard(e-1),b=heard(e);return Math.max(a,b)>.18&&Math.min(a,b)<Math.max(a,b)*.35};
    const share=e=>(sum[edges[e+1]]-sum[edges[e]])/(edges[e+1]-edges[e]);
    for(let again=true;again;){again=false;let worst=0,at=-1;
      for(let e=1;e<edges.length-1;e++){const short=Math.min(edges[e]-edges[e-1],edges[e+1]-edges[e]),bad=short<6||short<10&&!plain(e)?20-short:Math.abs(share(e-1)-share(e))<=.6?1:0;if(bad>worst){worst=bad;at=e}}
      if(at>0){edges.splice(at,1);again=true}}
    for(let e=1;e<edges.length;e++)split(edges[e-1],edges[e],0);
    const out=[];
    for(const c of cuts){const m=readMeter(times.slice(c.a,c.b),peaks,c.cy,s.bpm),down=Math.min(c.b-1,c.a+m.phase);
      const last=out.at(-1);
      if(last&&last.meter===m.meter&&last.unit===m.unit&&last.group===m.group){last.to=c.b;continue}
      out.push({from:c.a,to:c.b,down,...m})}
    if(out.length)out.at(-1).to=times.length;
    for(const o of out)if(o.group===1&&o.meterConfidence>.5&&slips(tab,o)){o.meterConfidence=.5;o.guess=true}
    return out;
  }
  /* Does the first beat stay where it is? After a bar or two of another length, everything that follows
     fits the same meter at another place: too short to name, but a reason not to be sure. */
  function slips(tab,o){
    const k=parseInt(o.meter)/(o.unit==='dq'?3:1),end=Math.min(o.to,tab.n),w=4*k;if(!(k>=2)||end-o.from<w*2)return false;
    const {profile}=cycleCost(tab,k,o.from,o.from+w*2>end-w?o.from+w:o.from+w*2),off=(a,by)=>{let s=0;for(let f=0;f<FEATURES;f++)for(let j=0;j<w;j++)s+=(tab.x[f][a+j]-profile[f][mod(a-o.from+j+by,k)])**2;return s};
    for(let a=o.from;a+w<=end;a+=k){const here=off(a,0);for(let by=1;by<k;by++)if(off(a,by)<here*.5)return true}
    return false;
  }
  function buildSections(windows,features,duration,begin=0){
    const tempo=tempoSections(windows,features,duration,begin);
    if(!tempo.length)return {sections:[],beats:[]};
    const sections=[],beats=[];
    for(const s of tempo){
      s.anchor=firstBeat(features,s);
      const times=trackBeats(features,[s],windows),local=peaksIn(features,s.start-.2,s.end+.2);
      if(times.length<4){sections.push(normalizeSection({...s,meter:'4/4',unit:'q',meterConfidence:0},s.end));beats.push(...times);continue}
      let parts=meterSections(s,times,local);
      if(parts.length===1){const own=times.slice(parts[0].from,parts[0].to);
        if(isHemiola(own,local,{...parts[0],phase:parts[0].down-parts[0].from})){
          const slow={...s,bpm:s.bpm/1.5,anchor:times[parts[0].down]},again=trackBeats(features,[slow],[]);
          if(again.length>=4){const p=meterSections(slow,again,local);if(p.every(x=>x.unit==='dq')){parts=p;s.bpm=slow.bpm;times.splice(0,times.length,...again)}}}}
      parts.forEach((m,i)=>{
        const start=i?times[m.from]:s.start,end=i<parts.length-1?times[parts[i+1].from]:s.end;
        // no bar to be found, but every half beat holds a triplet: those halves are the beats of a
        // fast compound meter, if they do show a bar
        if(m.unit==='q'&&m.meterConfidence<.3&&s.bpm<=110&&end-start>=6){
          const quick={...s,start,end,bpm:s.bpm*2,anchor:times[m.from]},fine=trackBeats(features,[quick],[]);
          if(fine.length>=12&&tripletShare(fine,local)>.5){const p=meterSections(quick,fine,local);
            const most=p.reduce((x,y)=>y.to-y.from>x.to-x.from?y:x);
            if(most.unit==='dq'&&most.meterConfidence>=.3&&p.every(x=>x.group===1)&&p.reduce((c,x)=>c+(x.unit==='dq'?x.to-x.from:0),0)>fine.length*.6){
              p.forEach((x,j)=>sections.push(normalizeSection({...quick,...x,start:j?fine[x.from]:start,anchor:fine[x.down]},j<p.length-1?fine[p[j+1].from]:end)));beats.push(...fine);return}}}
        const own=times.slice(m.from,m.to).filter((_,j)=>mod(m.from+j-m.down,m.group)===0);
        // exact average speed from the tracked beats, unless the tempo drifts
        let bpm=s.bpm/m.group;const span=own.at(-1)-own[0],exact=60*(own.length-1)/span;if(own.length>=8&&Math.abs(exact/bpm-1)<.02)bpm=exact;
        // in a steady section every beat helps to place the first one
        let anchor=times[m.down];const j0=own.indexOf(anchor),each=60/bpm,off=own.map((x,j)=>x-(j-j0)*each-anchor);
        if(j0>=0&&own.length>=8&&off.every(x=>Math.abs(x)<.05))anchor+=mean(off);
        // Very fast music is easily read at half speed. With sounds as loud and as sharp as beats in between, a bar
        // of three to seven of those (or four, where half speed only finds two) decides for the fast one.
        if(m.unit==='q'&&m.group===1&&s.bpm>=90&&s.bpm<=150&&end-start>=6&&!maybeHalf(features,start,end,s.bpm)){
          const gap=between(own.map(t=>({t})),local);
          if(gap.offRate>.8&&gap.edge>.7&&gap.offLoud>gap.onLoud*.55){
            const quick={...s,start,end,bpm:s.bpm*2,anchor:times[m.from]},fine=trackBeats(features,[quick],[]);
            if(fine.length>=16){const c=bestCycle(beatTable(fine,local,60/quick.bpm),0,fine.length,[2,3,4,5,6,7,8,10,12]),half=parseInt(m.meter);
              if([3,4,5,7].includes(c.k)&&c.confidence>=.5&&(c.k<2*half||m.meterConfidence<.12)||c.k===4&&half===2&&c.confidence>=.5){
                const span=fine.at(-1)-fine[0],exact=60*(fine.length-1)/span,bpm=Math.abs(exact/quick.bpm-1)<.02?exact:quick.bpm;
                sections.push(normalizeSection({...quick,bpm,meter:c.k+'/4',unit:'q',meterConfidence:Math.min(c.confidence,.6),confidence:Math.min(s.confidence,.5),alt:bpm/2,anchor:fine[c.phase]},end));beats.push(...fine);return}}}}
        // sounds between the beats that are nearly as loud as the beats: twice the speed fits as well
        const gap=between(own.map(t=>({t})),local),calm=windows.filter(w=>w.bpm&&w.center>=start&&w.center<=end),calmly=calm.length>0&&calm.filter(w=>w.slow).length>=calm.length/2,both=!calmly&&m.unit==='q'&&m.group===1&&bpm*2<=300&&gap.offRate>.8&&gap.offLoud>gap.onLoud*.55;
        const half=!both&&m.unit==='q'&&m.group===1&&!calmly&&maybeHalf(features,start,end,bpm);
        if(!calmly&&s.confidence>.5&&vague(features,start,end,bpm))s.confidence=.5;
        sections.push(normalizeSection({...s,...m,start,bpm,anchor,...(half?{alt:bpm/2,confidence:Math.min(s.confidence,.5)}:both?{alt:bpm*2,confidence:Math.min(s.confidence,.5)}:{})},end));beats.push(...own)});
    }
    // 2/4 against 4/4, or no evidence at all: follow a better supported neighbour at a
    // similar pulse, and keep the confidence low so the page still asks for a check
    sections.forEach((s,i)=>{for(const b of [sections[i-1],sections[i+1]]){if(!b?.bpm||!s.bpm||b.unit!==s.unit||b.meterConfidence<=s.meterConfidence||Math.abs(b.bpm/s.bpm-1)>.15)continue;
      if(s.meterConfidence<.12||s.meter==='2/4'&&b.meter==='4/4'&&(s.meterConfidence<.3||s.end-s.start<9)){s.meter=b.meter;s.meterConfidence=round(Math.min(s.meterConfidence,.35));break}}});
    for(let i=1;i<sections.length;i++){const a=sections[i-1],b=sections[i],bar=60/a.bpm*(parseInt(a.meter)/(a.unit==='dq'?3:1)),d=mod(b.anchor-a.anchor+bar/2,bar)-bar/2;
      if(a.meter===b.meter&&a.unit===b.unit&&Math.abs(a.bpm/b.bpm-1)<.015&&(Math.abs(d)<.12||Math.min(a.meterConfidence,b.meterConfidence)<.2)){
        // the first beat moved and the stretch in between was too short to name: one section, but not a sure one
        const moved=Math.abs(d)>=.12&&Math.min(b.end-b.start,a.end-a.start)>=bar*1.5||a.guess||b.guess;
        const la=a.end-a.start,lb=b.end-b.start;if(b.meterConfidence>a.meterConfidence)a.anchor=b.anchor;
        for(const k of ['bpm','confidence','meterConfidence'])a[k]=round((a[k]*la+b[k]*lb)/(la+lb));a.bpm=bpmRound(a.bpm);a.end=b.end;if(moved){a.guess=true;a.meterConfidence=Math.min(a.meterConfidence,.5)}sections.splice(i--,1)}}
    // two bars or so between others show that something changes, hardly to what
    if(sections.length>1)for(const s of sections)if(s.bpm&&(s.end-s.start)*s.bpm/60<10)s.guess=true;
    return {sections,beats:[...new Set(beats)].sort((a,b)=>a-b)};
  }
  function trackBeats(features,sections,windows){
    const out=[];
    for(let i=0;i<sections.length;i++){
      const s=sections[i];if(!s.bpm)continue;const local=peaksIn(features,Math.max(0,s.start-.5),Math.min(features.duration,s.end+.5)),normal=Math.max(.01,med(local.map(p=>p.amp))),p=local.map(z=>({...z,w:clamp(z.amp/normal,.04,5)}));
      const nearWins=windows.filter(w=>w.bpm&&w.center>=s.start-10&&w.center<=s.end+10);
      const periodAt=t=>{
        let a=null,b=null;for(const w of nearWins){if(w.center<=t)a=w;else{b=w;break}}
        // Don't mix contradictory metric pulse units across section changes.
        if(a&&Math.abs(a.bpm/s.bpm-1)>.18)a=null;
        if(b&&Math.abs(b.bpm/s.bpm-1)>.18)b=null;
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
  /* A window that heard nothing, or counted a slow beat too fast, asks the ones next to it: does their beat go on here? */
  function neighbours(f,windows){
    const sure=w=>w?.bpm&&(w.slow||w.confidence>.6),pass=(i,d)=>{const w=windows[i],by=windows[i+d];if(!sure(by)||w.slow||w.bpm&&!(by.slow&&w.bpm>by.bpm*1.3))return;
      const z=goesWith(f,w.start,w.end,by.bpm);if(!z||z.hits<.65||(w.bpm?z.between>.45||z.same<.35:z.same+z.level<.75))return;
      const again=estimateWindow(f,w.start,w.end,[w.start,w.end],z);if(again.bpm&&Math.abs(again.bpm/z.bpm-1)<.05)windows[i]={...again,center:w.center,start:w.start,end:w.end,slow:by.slow,relayed:true}};
    for(let i=1;i<windows.length;i++)pass(i,-1);for(let i=windows.length-2;i>=0;i--)pass(i,1);
  }
  /* Windows in which nothing but noise was heard. The music next to it ends with its last clear attack and
     starts again with the first one. */
  function withoutNoise(f,windows,from,to){
    const out=[],clear=(a,b)=>peaksIn(f,a,b).filter(q=>q.rise>=3);let at=from;
    for(let i=0;i<windows.length;i++){if(!windows[i].beatless)continue;
      let j=i;while(windows[j+1]?.beatless)j++;
      const before=windows[i-1],after=windows[j+1],mid=(a,b)=>(a.center+b.center)/2;
      const last=before&&clear(before.start,windows[i].center).at(-1)?.t,first=after&&clear(windows[j].center,after.end)[0]?.t;
      const on=before&&carriesOn(f,before,before.center,1),back=after&&carriesOn(f,after,after.center,-1);
      const a=before?Math.max((last??(on==null?mid(before,windows[i]):0))+(before.bpm?Math.min(1.5,48/before.bpm):0),on??0):from;
      const b=after?Math.min(first!=null?first-.02:back==null?mid(windows[j],after):to,back??to):to;i=j;
      if(b-a<4&&(before||after))continue;
      // very slow beats under loud hiss are too few for one window: do those next to it simply go on here?
      const goesOn=(w,x,y)=>{const step=60/w.bpm,own=[];for(let k=Math.ceil((x-w.anchor)/step);w.anchor+k*step<y;k++)own.push(w.anchor+k*step);return own.length>2&&(standOut(peaksIn(f,x-1,y+1),own,step)>1.8||laid(f,own,step,x,y).same>EVEN)};
      if(before?.bpm&&goesOn(before,a,Math.min(b,a+10))||after?.bpm&&goesOn(after,Math.max(a,b-10),b))continue;
      if(a>at+.05)out.push([at,a]);out.push([a,b,'silent']);at=b}
    if(!out.length)return null;
    if(to>at+.05)out.push([at,to]);return out;
  }
  // nothing at all (about -66 dB and less), as opposed to sound in which no beat can be found
  const hushed=(f,from,to)=>{const s=Array.from(f.level.subarray(Math.floor((from+.3)*f.fps),Math.ceil((to-.3)*f.fps))).sort((x,y)=>x-y);return !s.length||s[Math.floor((s.length-1)*.9)]<Math.log(.0005)};
  async function analyzeCore(samples,sr,{onProgress,signal}={}){
    if(!samples?.length||!sr)throw Error('沒有音訊可分析');
    const scan=makeScanner(samples,sr);
    while(!scan.done()){
      if(signal?.aborted)throw abort();
      const n=scan.step(1200);onProgress?.(clamp(.68*n/Math.max(1,scan.F),0,.68));await pause();
    }
    if(signal?.aborted)throw abort();
    const f=scan.finish(),duration=f.duration;
    if(f.quiet||f.peaks.length<4){onProgress?.(1);return {...empty(duration),sections:[normalizeSection({...empty(duration),start:0,silent:true,hush:hushed(f,0,duration)},duration)]}};
    // music on either side of a long pause is analysed on its own: the beat may well
    // come back at another place, and the pause itself is no evidence of anything
    // so quiet that it looks like a pause, yet with a steady beat: very soft music, analysed on its own as well
    const pulse=(a,b)=>{for(let c=a;b-c>=4;c+=6){const w=estimateWindow(f,c,Math.min(b,c+12));if(w.confidence>.6&&laid(f,w.beats,60/w.bpm,c,Math.min(b,c+12)).same>EVEN)return true}
      for(let c=a;b-c>=9;c+=12){const z=slowBeat(f,c,Math.min(b,c+24));if(z&&z.same+z.level>1.1)return true}return false};
    const spans=[];let at=0;for(const [a,b] of f.silences){if(a>at+.05)spans.push([at,a]);spans.push([a,b,pulse(a,b)?'soft':'silent']);at=b}if(duration>at+.05||!spans.length)spans.push([at,duration]);
    if(!spans.some(([a,b,kind])=>kind!=='silent'&&b-a>=3))spans.splice(0,spans.length,[0,duration]);
    const sections=[],beats=[];let told=.68,wasSoft=false;
    while(spans.length){
      const [from,to,kind]=spans.shift(),quiet=kind==='silent',soft=kind==='soft';
      if(quiet||to-from<3){
        // silence observes nothing. A few beats between two pauses are heard, but too few to judge.
        const heard=!quiet&&peaksIn(f,from,to).length>0;
        if(to-from<.3&&!heard&&sections.length){sections.at(-1).end=round(to);continue}
        sections.push({start:round(from),end:round(to),borrow:true,heard});continue}
      const long=to-from,win=Math.min(long,12),step=3.6,centers=[];
      if(long<=win)centers.push(from+long/2);else{
        for(let c=from+win/2;c<to-win/2+.001;c+=step)centers.push(c);
        const last=to-win/2;if(last-centers[centers.length-1]>.5)centers.push(last)
      }
      const windows=[];
      for(let i=0;i<centers.length;i++){
        if(signal?.aborted)throw abort();
        const c=centers[i],a=Math.max(from,c-win/2),b=Math.min(to,c+win/2);
        windows.push({...estimateWindow(f,a,b,[Math.max(from,c-win),Math.min(to,c+win)]),center:c,start:a,end:b});
        onProgress?.(told=Math.max(told,.68+.28*(from+(to-from)*(i+1)/centers.length)/duration));
        if(i%3===0)await pause();
      }
      neighbours(f,windows);
      // noise without a beat, in between or on its own, is a pause as well: cut it out and look at the rest again
      const rest=withoutNoise(f,windows,from,to);
      if(rest){spans.unshift(...rest);continue}
      const part=buildSections(windows,f,to,from);
      if(!part.sections.length)sections.push({start:round(from),end:round(to),borrow:true,heard:true});
      // the same music, only softer or louder from here on, is one section
      const prev=sections.at(-1),next=part.sections[0];
      if(prev&&next&&(soft||wasSoft)&&!prev.borrow&&prev.meter===next.meter&&prev.unit===next.unit&&Math.abs(prev.bpm/next.bpm-1)<.02){
        const step=60/prev.bpm*(+prev.meter.split('/')[0]||1)/(prev.unit==='dq'?3:1),gap=(next.anchor-prev.anchor)/step;
        // counted from the first beat before it, the next first beat falls into place
        if(Math.abs(gap-Math.round(gap))*step<.25*60/prev.bpm+.004*(next.start-prev.start)){prev.end=next.end;prev.confidence=Math.min(prev.confidence,next.confidence);prev.meterConfidence=Math.min(prev.meterConfidence,next.meterConfidence);part.sections.shift()}}
      sections.push(...part.sections);beats.push(...part.beats);wasSoft=soft;
    }
    // two pauses in a row are one
    for(let i=1;i<sections.length;i++){const a=sections[i-1],b=sections[i];if(a.borrow&&b.borrow&&!a.heard&&!b.heard&&hushed(f,a.start,a.end)===hushed(f,b.start,b.end)){a.end=b.end;sections.splice(i--,1)}}
    // those stretches keep the speed of the music before them (at the very start: after them)
    sections.forEach((s,i)=>{if(!s.borrow)return;
      const near=sections.slice(0,i).reverse().find(x=>x.bpm&&!x.borrow)||sections.find(x=>x.bpm&&!x.borrow)||empty(duration);
      const own={...near,start:s.start,confidence:0,meterConfidence:0,silent:!s.heard,guess:s.heard,hush:!s.heard&&hushed(f,s.start,s.end)};
      if(s.heard&&near.bpm){own.anchor=firstBeat(f,{...own,end:s.end});const list=peaksIn(f,s.start,s.end).map(p=>({...p,w:p.amp}));
        for(const t of trackBeats(f,[{...own,end:s.end}],[]))if(nearPeak(list,t,.06))beats.push(t)}
      delete own.alt;sections[i]=normalizeSection(own,s.end)});
    // a sound shorter than that at the very start or end belongs to its neighbour
    for(let i=0;i<sections.length;i++){const s=sections[i],o=sections[i-1]||sections[i+1];if(o&&s.end-s.start<.3&&sections.length>1){if(sections[i-1])o.end=s.end;else o.start=s.start;sections.splice(i--,1)}}
    beats.sort((a,b)=>a-b);
    if(!sections.length)sections.push(normalizeSection({...empty(duration),start:0},duration));
    sections[0].start=0;sections.at(-1).end=round(duration);
    const good=sections.filter(s=>s.bpm&&!s.silent),main=good.reduce((a,b)=>!a||b.end-b.start>a.end-a.start?b:a,null)||empty(duration);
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
