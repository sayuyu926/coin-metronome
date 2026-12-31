/* Soft playing, built in memory: winds, strings, voice, organ, piano. No recordings, no drums. Deterministic (seeded).
   Notes swell instead of being struck, last until the next one, change length and loudness; the room adds hiss. */
'use strict';
const SR=11025,mix=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
/* att: seconds until a note is full; hold: how much of its length it sounds; fall: how fast it dies away by itself */
const VOICES={wind:{att:[.03,.09],hold:[.8,.97],fall:.25,harm:[1,.5,.6,.25,.2],vib:.004},strings:{att:[.05,.15],hold:[.88,1],fall:.15,harm:[1,.7,.45,.35,.25],vib:.006},
  voice:{att:[.05,.12],hold:[.75,.95],fall:.3,harm:[1,.8,.35,.3,.1],vib:.012},organ:{att:[.02,.06],hold:[.85,.98],fall:0,harm:[1,.6,.4,.3,0],vib:0},piano:{att:[.004,.012],hold:[1,1],fall:1.6,harm:[1,.5,.3,.15,.08],vib:0}};
const SCALE=[0,2,4,5,7,9,11,12,14,16],SHAPE={2:[1,.7],3:[1,.68,.72],4:[1,.7,.82,.68]};
/* parts: {bpm,to?,meter,beats,bars,gain?,end?}; gain..end is a hairpin. rest: bars without a note. hold: extra beats on the last beat */
function play(parts,{voice='wind',att=null,snr=40,seed=1,lead=.4,sr=SR,busy=.35}={}){
  const r=mix(seed*7919+17),v=VOICES[voice],notes=[],truth=[];let t=lead,step=3;
  for(const p of parts){const n=p.beats,total=p.bars*n,start=t,beats=[],triple=p.meter.endsWith('/8');
    for(let i=0;i<total;i++){const bpm=p.to?p.bpm+(p.to-p.bpm)*i/total:p.bpm,last=i===total-1,d=60/bpm*(last&&p.hold?1+p.hold:1),k=i%n,silent=p.rest?.includes(Math.floor(i/n));
      const g=(p.gain??1)*((p.end??p.gain??1)/(p.gain??1))**(i/total)*(SHAPE[n]||SHAPE[4])[k%4]*(.9+.2*r());if(!silent)beats.push(t);
      if(!silent&&(!notes.length||notes.at(-1).end<=t+.02)){
        const long=k%2===0&&k+1<n&&!last&&r()<.2?2:1,parts2=long>1||last&&p.hold?1:r()<busy?(triple?3:2):1,len=d*long/parts2;
        for(let q=0;q<parts2;q++){step=Math.max(0,Math.min(9,step+Math.floor(r()*5)-2+(q?1:0)));notes.push({t:t+q*len+(r()-.5)*.016,len,end:t+(q+1)*len,g:g*(q?.72:1),hz:261.6*2**(SCALE[step]/12)})}}
      // the accompaniment: a bass note on the first beat of the bar, a softer chord note on the others
      if(!silent)notes.push({t:t+(r()-.5)*.012,len:d*(k?.85:.95),end:0,g:g*(k?.4:.75),hz:(k?196:98)*2**(SCALE[Math.floor(r()*5)]/12),bass:1}),notes.sort((a,b)=>(a.end&&1)-(b.end&&1)||a.t-b.t);
      t+=d}
    truth.push({start,end:t,bpm:p.bpm,to:p.to||p.bpm,meter:p.meter,beatsPerBar:n,beats,gain:p.gain??1,gainAtEnd:p.end??p.gain??1})}
  const dur=t+.6,x=new Float32Array(Math.ceil(dur*sr));
  for(const z of notes){const a=(att??v.att[0]+r()*(v.att[1]-v.att[0]))*(z.bass?.8:1),hold=v.hold[0]+r()*(v.hold[1]-v.hold[0]),on=Math.max(a*1.2,z.len*hold),off=.05+.05*r(),n=Math.round((on+off)*sr),o=Math.round(z.t*sr),ph=r()*6;
    let phase=0;for(let i=0;i<n;i++){const s=i/sr,j=o+i;phase+=6.28318*z.hz*(1+v.vib*Math.min(1,s/.4)*Math.sin(34*s+ph))/sr;if(j<0||j>=x.length)continue;
      const e=(s<a?.5-.5*Math.cos(3.14159*s/a):1)*(s>on?Math.max(0,1-(s-on)/off):1)*Math.exp(-v.fall*s)*z.g;let y=0;for(let h=0;h<5;h++)if(z.hz*(h+1)<sr*.45)y+=v.harm[h]*Math.sin(phase*(h+1));x[j]+=.12*e*y}}
  // the room is as loud everywhere, measured against the loudest part
  const loud=truth.reduce((a,b)=>b.gain>a.gain?b:a);let s=0,c=0;for(let i=Math.round(loud.start*sr);i<loud.end*sr;i++){s+=x[i]*x[i];c++}
  const amp=Math.sqrt(s/c)/10**(snr/20)*1.732;if(snr<90)for(let i=0;i<x.length;i++)x[i]+=amp*(2*r()-1);
  return {samples:x,sr,truth,duration:x.length/sr};
}
const METERS=[['4/4',4],['4/4',4],['3/4',3],['3/4',3],['2/4',2],['6/8',2]],BPMS=[24,32,40,48,60,72,96,120],KINDS=['steady','steady','loud-soft-loud','change in the soft part','hairpin','rests','fermata','slowing','speeding'];
/* One random piece. dev: 0-999 were used while tuning; 5000 and up never were. */
function soft(seed){
  const r=mix(seed*104729+5);for(let i=0;i<4;i++)r();const pick=a=>a[Math.floor(r()*a.length)],kind=KINDS[seed%KINDS.length],[meter,n]=pick(METERS),bpm=r()<.5?pick(BPMS):Math.round(30+r()*100),bars=(b,n,s)=>Math.max(3,Math.round(s*b/60/n));
  const o={voice:pick(Object.keys(VOICES)),snr:pick([60,40,30,24,18]),seed:seed+1,busy:r()*.5},low=pick([.3,.1,.05]),B=bars(bpm,n,Math.max(20,960/bpm)),P=(b,m,k,bars,x={})=>({bpm:b,meter:m,beats:k,bars,...x});let parts,all=1;
  if(kind==='steady'){all=pick([1,.1,.03,.01]);parts=[P(bpm,meter,n,B*2)]}
  else if(kind==='loud-soft-loud')parts=[P(bpm,meter,n,B),P(bpm,meter,n,B,{gain:low}),P(bpm,meter,n,B)];
  else if(kind==='change in the soft part'){let m;do m=pick(METERS);while(m[0]===meter);const b=Math.round(bpm*pick([.7,.75,1.3,1.4]));parts=[P(bpm,meter,n,B),P(b,...m,bars(b,m[1],Math.max(20,960/b)),{gain:low}),P(bpm,meter,n,B)]}
  else if(kind==='hairpin')parts=r()<.5?[P(bpm,meter,n,B,{gain:1,end:low}),P(bpm,meter,n,B,{gain:low,end:1})]:[P(bpm,meter,n,B*2,{gain:1,end:low})];
  else if(kind==='rests')parts=[P(bpm,meter,n,B*2,{rest:[Math.floor(B*.6),Math.floor(B*1.3)]})];
  else if(kind==='fermata')parts=[P(bpm,meter,n,B,{hold:2+Math.floor(r()*2)+r()*.5}),P(bpm,meter,n,B)];
  else parts=[P(bpm,meter,n,B),P(bpm,meter,n,B,{to:bpm*(kind==='slowing'?.72:1.35)})];
  const c=play(parts,o);if(all!==1)c.samples=c.samples.map(v=>v*all);c.kind=kind;c.gain=all;c.snr=o.snr;c.voice=o.voice;c.label=`${kind} ${bpm} ${meter} ${o.voice} ${o.snr} dB x${all===1?low:all}`;return c;
}
/* The same everywhere: tempo x loudness x attack x hiss, one held note per beat. */
function grid(bpm,gain,att,snr,seed=1){const c=play([{bpm,meter:'4/4',beats:4,bars:Math.ceil(Math.max(28,960/bpm)*bpm/240)}],{voice:'wind',att,snr,seed,busy:0});if(gain!==1)c.samples=c.samples.map(v=>v*gain);return c}
/* No music at all. */
const NOISE=['hiss','room','rumble','hum','fan','crowd','drone','silence','knocks','waver'];
/* clear sounds at any moment: a knock now and then, or a held tone that is pushed out of tune */
function events(kind,r,x,sr){const f=120+500*r(),tau=.08+.3*r(),lev=.02+.03*r(),hiss=.003+.02*r();let at=0,e=0;
  for(let i=0;i<x.length;i++){const t=i/sr;if(t>=at){at=t+.05+r()**2;e=r()}e*=Math.exp(-1/(tau*sr));const n=2*r()-1;x[i]=kind==='waver'?lev*Math.sin(6.2832*f*t+e*7)+n*hiss:lev*.3*Math.sin(6.2832*f*t)+n*(e*.03+hiss*.3)}return x}
function nothing(kind,seed,sec=30,sr=SR){const r=mix(seed*31337+7),x=new Float32Array(Math.round(sec*sr)),amp=[.3,.05,.01,.002][seed%4];if(kind==='silence')return x;if(kind==='knocks'||kind==='waver')return events(kind,r,x,sr);let a=0,g=.5,to=.5;const w=1+r()*.6;
  for(let i=0;i<x.length;i++){const n=2*r()-1,s=i/sr;if(kind==='hiss')a=n;else if(kind==='room')a=.95*a+.3*n;else if(kind==='rumble')a=.995*a+.1*n;else if(kind==='hum')a=.6*Math.sin(377*s)+.25*Math.sin(754*s)+.2*n;else if(kind==='fan')a=n*(.75+.25*Math.sin(w*s));
    else if(kind==='drone')a=.5*Math.sin(691*s+.8*Math.sin(.9*w*s))+.3*Math.sin(1036*s)+.1*n;else{if(i%Math.round(sr*.18)===0)to=.2+r()*.8;g+=(to-g)*8.8/sr;a=.9*a+.3*n}
    x[i]=amp*(kind==='crowd'?a*g:a)}return x}
module.exports={play,soft,grid,nothing,NOISE,KINDS,VOICES,BPMS,SR};
