/* Sound without a beat must not turn into a tempo, and soft or noisy music must stay music:
   node --test tests/analysis-noise.test.cjs */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{build,P}=require('./rhythm-synth.cjs'),{analyzeTrack,estimate}=require('../analysis-v2.js');
const SR=11025,rng=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/2147483648-1};
const make=f=>(sec,amp,seed=1,sr=SR)=>{const r=rng(seed),x=new Float32Array(Math.floor(sec*sr));f(x,r,sr);let s=0;for(const v of x)s+=v*v;const k=amp/Math.sqrt(s/x.length);return x.map(v=>v*k)};
const NOISE={
  hiss:make((x,r)=>{for(let i=0;i<x.length;i++)x[i]=r()}),
  room:make((x,r)=>{let a=0;for(let i=0;i<x.length;i++)x[i]=a=.95*a+r()}),
  rumble:make((x,r)=>{let a=0;for(let i=0;i<x.length;i++)x[i]=a=.995*a+r()}),
  hum:make((x,r,sr)=>{for(let i=0;i<x.length;i++)x[i]=Math.sin(376.99*i/sr)+.4*Math.sin(753.98*i/sr)+.3*r()}),
  fan:make((x,r,sr)=>{for(let i=0;i<x.length;i++)x[i]=r()*(.7+.3*Math.sin(1.45*i/sr))}),
  crowd:make((x,r,sr)=>{let g=.5,to=.5,b=0;for(let i=0;i<x.length;i++){if(i%Math.round(sr*.18)===0)to=.2+Math.abs(r())*.8;g+=(to-g)*8.8/sr;b=.9*b+r()*.3;x[i]=b*g}})};
const join=(...a)=>{const x=new Float32Array(a.reduce((s,y)=>s+y.length,0));let o=0;for(const y of a){x.set(y,o);o+=y.length}return x};
const song=(o={},parts=[P(96,'4/4',4,10)])=>build(parts,{jitter:.006,sr:SR,...o}).samples;

for(const [name,f] of Object.entries(NOISE))test(name+' alone: no tempo, no beats, whole file and live windows',async()=>{
  for(const amp of [.003,.02,.1])for(let seed=1;seed<=3;seed++){
    const x=f(30,amp,seed);for(const len of [8,10,12])for(let a=0;a+len<=30;a+=len)assert.equal(estimate(x.subarray(a*SR,(a+len)*SR),SR).bpm,null,`${len} s at ${a}, ${amp}, seed ${seed}`);
    if(seed>1)continue;const r=await analyzeTrack(x,SR);assert.equal(r.bpm,null);assert.equal(r.beats.length,0);assert.deepEqual(r.sections.map(s=>[s.bpm,s.confidence,!!s.silent]),[[null,0,true]])}
  const x=f(12,.02,9,44100);assert.equal(estimate(x,44100).bpm,null,'44.1 kHz')});
test('the reported case: ten silent bars with hiss',async()=>{const c=build([P(96,'4/4',4,10,{silent:1})],{noise:.01,sr:SR}),r=await analyzeTrack(c.samples,c.sr);
  assert.equal(r.bpm,null);assert.equal(r.beats.length,0);assert.equal(estimate(c.samples.slice(0,12*SR),SR).bpm,null)});
for(const [name,f] of Object.entries(NOISE))test('music, 25 s of '+name+' as loud as the music, music: a pause',async()=>{
  const a=song(),b=song({seed:4}),end=a.length/SR,r=await analyzeTrack(join(a,f(25,.06),b),SR),s=r.sections;
  assert.deepEqual(s.map(x=>!!x.silent),[false,true,false],JSON.stringify(s));for(const x of [s[0],s[2]])assert.ok(Math.abs(x.bpm-96)<1&&x.meter==='4/4'&&x.confidence>.8,JSON.stringify(x));
  assert.ok(Math.abs(s[1].start-end)<1.6&&Math.abs(s[2].start-end-25)<.6,JSON.stringify(s));assert.ok(!r.beats.some(t=>t>end+1.6&&t<end+24.4))});
test('noise before and after the music',async()=>{const m=song(),n=NOISE.crowd(20,.05);let r=await analyzeTrack(join(n,m),SR);assert.deepEqual(r.sections.map(s=>!!s.silent),[true,false]);assert.ok(Math.abs(r.sections[1].start-20)<.6&&Math.abs(r.bpm-96)<1);
  r=await analyzeTrack(join(m,n),SR);assert.deepEqual(r.sections.map(s=>!!s.silent),[false,true]);assert.ok(Math.abs(r.bpm-96)<1)});
test('soft playing, slow playing and loud hiss under music are still music',async()=>{
  for(const [bpm,meter,n] of [[104,'4/4',4],[72,'3/4',3],[60,'6/8',2],[40,'4/4',4]])for(const [gain,noise] of [[.03,.0003],[1,.03],[1,.06]]){
    const x=song({noise:noise/gain,vary:.15,chords:.05},[P(bpm,meter,n,Math.ceil(30*bpm/60/n))]).map(v=>v*gain),r=await analyzeTrack(x,SR);
    assert.ok(r.sections.every(s=>!s.silent)&&r.beats.length>30*bpm/60*.85&&r.beats.length<30*bpm/60*3.2,`${bpm} ${meter} ${gain}/${noise} `+JSON.stringify(r.sections));
    // 12 s of live listening: right, or no answer where eight beats drown in the hiss. Never something else.
    const e=estimate(x.subarray(0,12*SR),SR).bpm;assert.ok(e?[.5,1,2,3].some(k=>Math.abs(e/bpm/k-1)<.03):bpm===40&&noise===.06,`live ${bpm} ${gain}/${noise}: ${e}`)}
  // a soft verse between two loud ones
  const a=song({noise:.001}),b=song({noise:.001,seed:3}).map(v=>v*.06),r=await analyzeTrack(join(a,b,a),SR);assert.ok(r.sections.every(s=>!s.silent),JSON.stringify(r.sections));assert.ok(r.beats.filter(t=>t>27&&t<49).length>30)});
