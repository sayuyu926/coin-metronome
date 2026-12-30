/* Original synthesized percussion, built in memory. No recordings. Deterministic (seeded). */
'use strict';
const SR=22050;
const rng=seed=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
/* part: {bpm, to?, meter, beats (per bar), bars, style, sub}   beats are felt pulses; compound pulses are dotted quarters */
const ACC={2:[1,.45],3:[1,.42,.42],4:[1,.42,.66,.42],5:[1,.4,.4,.7,.4],7:[1,.4,.65,.4,.65,.4,.4]};
function build(parts,{jitter=0,noise=0,chords=0,seed=926,lead=.15,vary=0,sr=SR}={}){
  const r=rng(seed),ev=[],truth=[];let t=lead;
  for(const p of parts){
    const n=p.beats,compound=p.meter.endsWith('/8')&&n*3===+p.meter.split('/')[0],start=t,beats=[],total=p.bars*n;
    for(let i=0;i<total;i++){
      const bpm=p.to?p.bpm+(p.to-p.bpm)*i/total:p.bpm,d=60/bpm,k=i%n,at=t+(r()-.5)*2*jitter,v=1+(r()-.5)*2*vary;beats.push(t);
      const hit=(o,g,hz,nz)=>ev.push([at+o*d,g*v,hz,nz]);
      if(p.silent){}
      else if(p.style==='flat')hit(0,.52,440,.25);
      else if(p.style==='drums'){ // kick on 1 (and 3), snare on the backbeat, hi-hat subdivisions
        if(k===0||n===4&&k===2)hit(0,k?.7:.85,62,.05);else hit(0,.55,190,.6);
        if(compound){hit(0,.16,6000,.9);hit(1/3,.13,6000,.9);hit(2/3,.13,6000,.9)}else{hit(0,.16,6000,.9);hit(.5,.13,6000,.9)}}
      else{const a=ACC[n][k];hit(0,.86*a,a===1?155:a>.6?250:480,.25);
        if(compound){hit(1/3,.2,780,.25);hit(2/3,.2,780,.25)}else if(p.sub)hit(.5,p.subGain||.2,780,.25)}
      t+=d}
    truth.push({start,end:t,bpm:p.bpm,to:p.to||p.bpm,meter:p.meter,beatsPerBar:n,beats})}
  const len=Math.ceil((t+.25)*sr),x=new Float32Array(len);
  for(const [at,g,hz,nz] of ev){const a=Math.round(at*sr);for(let i=0;i<sr*.09&&a+i<len;i++){const s=i/sr;if(a+i>=0)x[a+i]+=g*Math.min(1,s/.0015)*Math.exp(-s*(hz<100?32:hz>2000?160:95))*((1-nz)*Math.sin(2*Math.PI*hz*s)+nz*(r()*2-1))}}
  // sustained chord changes on some beats, like a backing track; not always on the downbeat
  if(chords)for(const p of truth)p.beats.forEach((t0,i)=>{const down=i%p.beatsPerBar===0;if(!(down||r()<.18))return;
    const root=110*2**(Math.floor(r()*12)/12),a=Math.round(t0*sr),n=Math.round(sr*60/p.bpm*(1+r()*2));
    for(const q of [1,1.26,1.5,2])for(let j=0;j<n&&a+j<len;j++)x[a+j]+=chords*Math.min(1,j/sr/.015)*Math.exp(-j/sr*1.4)*Math.sin(2*Math.PI*root*q*j/sr)});
  if(noise)for(let i=0;i<len;i++)x[i]+=noise*(r()*2-1);
  for(let i=0;i<len;i++)x[i]=Math.max(-1,Math.min(1,x[i]*.8));
  return {samples:x,sr,truth,duration:len/sr};
}
const P=(bpm,meter,beats,bars,o={})=>({bpm,meter,beats,bars,...o});
/* key: which question the case asks. meter:null in expect means "no answer is justified" */
const CASES={
  'steady 4/4 96':[[P(96,'4/4',4,12)]],
  'steady 4/4 + eighths 120':[[P(120,'4/4',4,14,{sub:1})]],
  'steady 3/4 132':[[P(132,'3/4',3,16)]],
  'waltz + eighths 168':[[P(168,'3/4',3,20,{sub:1})]],
  'steady 2/4 march 112':[[P(112,'2/4',2,20)]],
  'steady 6/8 84':[[P(84,'6/8',2,16)]],
  'steady 6/8 60':[[P(60,'6/8',2,14)]],
  'steady 9/8 80':[[P(80,'9/8',3,10)]],
  'steady 12/8 70':[[P(70,'12/8',4,8)]],
  '5/4 110':[[P(110,'5/4',5,10)]],
  '7/4 140':[[P(140,'7/4',7,10)]],
  'drums 4/4 100':[[P(100,'4/4',4,12,{style:'drums'})]],
  'drums 3/4 120':[[P(120,'3/4',3,16,{style:'drums'})]],
  'human 4/4 96':[[P(96,'4/4',4,12,{sub:1})],{jitter:.012,vary:.18,noise:.01}],
  'human 3/4 126':[[P(126,'3/4',3,16)],{jitter:.012,vary:.18,noise:.01}],
  'human 6/8 76':[[P(76,'6/8',2,16)],{jitter:.010,vary:.15,noise:.01}],
  'noisy 4/4 104':[[P(104,'4/4',4,12)],{noise:.06}],
  'task: 96 4/4 > 132 3/4 > 84 6/8':[[P(96,'4/4',4,8),P(132,'3/4',3,12),P(84,'6/8',2,12)]],
  'human: 96 4/4 > 132 3/4 > 84 6/8':[[P(96,'4/4',4,8,{sub:1}),P(132,'3/4',3,12),P(84,'6/8',2,12)],{jitter:.01,vary:.15,noise:.01}],
  'same speed 4/4 > 3/4 100':[[P(100,'4/4',4,8),P(100,'3/4',3,10)]],
  'same speed 3/4 > 4/4 110 human':[[P(110,'3/4',3,12),P(110,'4/4',4,9)],{jitter:.01,vary:.15}],
  'drums 80 4/4 > 120 4/4':[[P(80,'4/4',4,7,{style:'drums'}),P(120,'4/4',4,10,{style:'drums'})]],
  'double and back 80 > 160 > 80':[[P(80,'4/4',4,8),P(160,'4/4',4,16),P(80,'4/4',4,8)]],
  'half and back 160 > 80 > 160':[[P(160,'4/4',4,16),P(80,'4/4',4,8),P(160,'4/4',4,16)]],
  'same speed 2/4 > 4/4 100':[[P(100,'2/4',2,20),P(100,'4/4',4,10)]],
  'same speed 4/4 > 12/8 84':[[P(84,'4/4',4,10),P(84,'12/8',4,10)]],
  'same speed 12/8 > 4/4 76':[[P(76,'12/8',4,8),P(76,'4/4',4,8,{sub:1})]],
  'same speed 6/8 > 12/8 76':[[P(76,'6/8',2,16),P(76,'12/8',4,8)]],
  'compound double 6/8 88 > 176':[[P(88,'6/8',2,18),P(176,'6/8',2,36)]],
  'compound half 6/8 176 > 88':[[P(176,'6/8',2,36),P(88,'6/8',2,18)]],
  'there and back 4/4 > 12/8 > 4/4 96':[[P(96,'4/4',4,10),P(96,'12/8',4,10),P(96,'4/4',4,10)]],
  'there and back 12/8 > 4/4 > 12/8 84':[[P(84,'12/8',4,10),P(84,'4/4',4,10),P(84,'12/8',4,10)]],
  'steady 4/4 208':[[P(208,'4/4',4,24)],{octave:1}],
  'chorus with loud eighths 90':[[P(90,'4/4',4,8),P(90,'4/4',4,10,{sub:1,subGain:.42}),P(90,'4/4',4,8)],{whole:1}],
  'gradual 90 to 130':[[P(90,'4/4',4,18,{to:130})]],
  'flat 96':[[P(96,'4/4',4,12,{style:'flat'})],{expect:null}],
  'flat human 120':[[P(120,'4/4',4,14,{style:'flat'})],{jitter:.012,vary:.18,noise:.01,expect:null}],
  'quiet 4/4 96':[[P(96,'4/4',4,12)],{gain:.01}],
  'silence':[[P(96,'4/4',4,8,{silent:1})],{expect:null}],
};
/* Random set. Seeds 0-149 were used while tuning; 1000 and up never were. A kick-snare 2/4 is
   left out: it sounds exactly like 4/4. Random tempo, meter, style, timing and backing chords. */
function random(seed){
  const r=rng(seed*7919+13);for(let i=0;i<5;i++)r();const pick=a=>a[Math.floor(r()*a.length)];
  const one=()=>{const [meter,beats]=pick([['4/4',4],['4/4',4],['4/4',4],['3/4',3],['3/4',3],['6/8',2],['6/8',2],['12/8',4],['9/8',3],['5/4',5],['2/4',2]]);
    const c=meter.endsWith('/8'),bpm=Math.round(c?50+r()*60:66+r()*94);
    return P(bpm,meter,beats,Math.ceil((17+r()*8)*bpm/60/beats),{style:c||beats===2||r()<.55?undefined:'drums',sub:r()<.5?1:0})};
  const parts=[one()];if(r()<.35){let b;do b=one();while(Math.abs(b.bpm/parts[0].bpm-1)<.08);parts.push(b)}
  const c=build(parts,{seed:seed+1,jitter:r()*.012,vary:r()*.2,noise:r()*.015,chords:r()<.6?.03+r()*.06:0});
  c.known=true;c.label=parts.map(p=>p.bpm+' '+p.meter+(p.style?' 鼓':'')+(p.sub?' +八分':'')).join(' > ');return c;
}
/* Changes that keep a simple relation: double, half, same speed, new subdivision. */
function changes(seed){
  const r=rng(seed*6151+29);for(let i=0;i<5;i++)r();const pick=a=>a[Math.floor(r()*a.length)],bars=(bpm,n)=>Math.ceil((20+r()*6)*bpm/60/n);
  const kind=pick(['double','half','back','meter','triplets','straight']),q=[['4/4',4],['3/4',3]],c=[['6/8',2],['12/8',4],['9/8',3]];let list;
  if(kind==='double'||kind==='half'||kind==='back'){const slow=Math.round(66+r()*38),m=pick(q),s=[slow,...m],f=[slow*2,...m];list=kind==='double'?[s,f]:kind==='half'?[f,s]:[s,f,s]}
  else{const b=Math.round(70+r()*(kind==='meter'?60:35));if(kind==='meter'){const a=pick(q);list=[[b,...a],[b,...q.find(x=>x!==a)]]}else{const a=[b,...pick(q)],t=[b,...pick(c)];list=kind==='triplets'?[a,t]:[t,a]}}
  const x=build(list.map(([bpm,meter,n])=>P(bpm,meter,n,bars(bpm,n),{sub:kind==='straight'&&!meter.endsWith('/8')&&r()<.5?1:0})),{seed:seed+1,jitter:r()*.01,vary:r()*.15,noise:r()*.01,chords:r()<.5?.03+r()*.05:0});
  x.known=true;x.label=kind+': '+list.map(l=>l[0]+' '+l[1]).join(' > ');return x;
}
/* There and back again, and double / half speed in compound meters. */
function returns(seed){
  const r=rng(seed*4409+71);for(let i=0;i<5;i++)r();const pick=a=>a[Math.floor(r()*a.length)],bars=(bpm,n)=>Math.ceil((20+r()*6)*bpm/60/n);
  const kind=pick(['compound double','compound half','compound back','aba','bab','meter back']),q=[['4/4',4],['3/4',3]],c=[['6/8',2],['12/8',4],['9/8',3]];let list;
  if(kind.startsWith('compound')){const b=Math.round(58+r()*32),m=pick(c),s=[b,...m],f=[b*2,...m];list=kind.endsWith('double')?[s,f]:kind.endsWith('half')?[f,s]:[s,f,s]}
  else{const b=Math.round(70+r()*(kind==='meter back'?60:35)),x=[b,...pick(q)],y=[b,...(kind==='meter back'?q.find(m=>m[0]!==x[1]):pick(c))];list=kind==='bab'?[y,x,y]:[x,y,x]}
  const x=build(list.map(([bpm,meter,n])=>P(bpm,meter,n,bars(bpm,n))),{seed:seed+1,jitter:r()*.01,vary:r()*.15,noise:r()*.01,chords:r()<.5?.03+r()*.05:0});
  x.known=true;x.label=kind+': '+list.map(l=>l[0]+' '+l[1]).join(' > ');return x;
}
const make=(name,seed)=>{const [parts,o={}]=CASES[name],b=build(parts,seed?{...o,seed}:o);if(o.gain)for(let i=0;i<b.samples.length;i++)b.samples[i]*=o.gain;b.known=o.expect!==null;b.gradual=parts.some(p=>p.to);b.octave=!!o.octave;if(o.whole){const T=b.truth;b.truth=[{...T[0],end:T.at(-1).end,beats:T.flatMap(t=>t.beats)}]}return b};
module.exports={random,changes,returns,CASES,make,build,P,SR};
