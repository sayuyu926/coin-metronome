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
/* Fourth review: soft attacks in hiss have no sharp edges, but every beat still rises and falls like the one before. */
const soft=(sec,hiss,seed,attack=.08,bpm=120)=>{const per=60/bpm;return Float32Array.from({length:sec*SR},(_,i)=>{const t=(i/SR)%per,at=typeof attack==='function'?attack(i/SR):attack;seed=(Math.imul(1664525,seed)+1013904223)>>>0;return (Math.floor(i/SR/per)%4?.065:.1)*Math.min(1,t/at)*Math.exp(-t/.22)*Math.sin(2*Math.PI*440*t)+hiss*(seed/2147483648-1)})};
test('soft attacks in hiss: all beats, whole file and live window',async()=>{for(const hiss of [.004,.006])for(const seed of [1,2,3,4,42]){const x=soft(24,hiss,seed),r=await analyzeTrack(x,SR),e=estimate(x.slice(0,12*SR),SR),say=hiss+' seed '+seed+' '+JSON.stringify(r.sections);
  assert.ok(Math.abs(r.bpm-120)<1.5&&r.beats.length===48&&r.sections.length===1&&!r.sections[0].silent,say);assert.ok(Math.abs(e.bpm-120)<1.5,say+e.bpm)}});
test('soft attacks only from 16 to 48 s: nothing is cut out',async()=>{const r=await analyzeTrack(soft(64,.008,3,t=>t>=16&&t<48?.08:.015),SR);assert.equal(r.sections.length,1,JSON.stringify(r.sections));assert.ok(r.beats.length>=127&&Math.abs(r.bpm-120)<.5)});
test('soft attacks, 20 s of the same hiss alone, soft attacks: still a pause',async()=>{for(const hiss of [.004,.006]){let s=99;const n=Float32Array.from({length:20*SR},()=>{s=(Math.imul(1664525,s)+1013904223)>>>0;return hiss*(s/2147483648-1)}),r=await analyzeTrack(join(soft(24,hiss,3),n,soft(24,hiss,5)),SR);
  assert.ok(!r.beats.some(t=>t>24.6&&t<43.4),JSON.stringify(r.sections));for(const x of r.sections)assert.equal(!!x.silent,x.start>23&&x.end<44.5,JSON.stringify(r.sections));assert.ok(Math.abs(r.sections.find(x=>x.silent).start-24)<.6&&Math.abs(r.sections.at(-1).start-44)<.6)}});
test('a very soft middle part is music: its own tempo and meter, or simply more of the same',async()=>{
  let c=build([P(96,'4/4',4,10),P(76,'3/4',3,12),P(96,'4/4',4,10)],{sr:SR});const [,m,z]=c.truth;let r=await analyzeTrack(c.samples.map((v,i)=>i/SR>=m.start-.05&&i/SR<z.start-.05?v*.01:v),SR);
  assert.deepEqual(r.sections.map(s=>[Math.round(s.bpm),s.meter,!!s.silent]),[[96,'4/4',false],[76,'3/4',false],[96,'4/4',false]]);assert.ok(Math.abs(r.sections[1].start-m.start)<.7&&Math.abs(r.sections[2].start-z.start)<.2,JSON.stringify(r.sections));
  c=build([P(96,'4/4',4,30)],{sr:SR});for(const gain of [.1,.03,.01]){r=await analyzeTrack(c.samples.map((v,i)=>i/SR>=25.05&&i/SR<50.05?v*gain:v),SR);assert.equal(r.sections.length,1,gain+' '+JSON.stringify(r.sections));assert.ok(!r.sections[0].silent&&r.beats.length>=118,r.beats.length)}});
/* Fourth review: a held tone pushed about at irregular moments. Some grid always fits a few of the pushes. The generator is the reviewer's own. */
const pushed=(seed,sec)=>{let at=0,g=0,e=0;const r=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1);return Float32Array.from({length:sec*SR},(_,i)=>{const t=i/SR,n=r();if(t>=at){at=t+.04+((1+r())/2)**2*.98;g=(r()+1)/2;e=g}e*=Math.exp(-1/(.18*SR));return n*.01+.02*Math.sin(2*Math.PI*340*t+e*7)})};
test('sounds at irregular moments are no beat, in any window live following looks at',()=>{
  let windows=0,single=0;for(const seed of [1009,1016,...Array.from({length:12},(_,i)=>1000+i)]){const x=pushed(seed,30);let last=null;for(let end=12;end<=30;end+=2){const from=Math.max(0,end-24),e=estimate(x.subarray(from*SR,end*SR),SR,{lead:Math.max(0,end-from-12)});windows++;if(e.bpm)single++;
    // index.html takes an unsure tempo only when it is heard three times in a row
    assert.ok(!e.bpm||e.confidence<=.5&&!(last&&Math.abs(e.bpm/last-1)<.035),seed+' until '+end+': '+e.bpm+' '+e.confidence);last=e.bpm}}
  assert.ok(single<=windows*.03,single+' of '+windows);
  const {nothing}=require('./soft-synth.cjs');let read=0;for(const kind of ['knocks','waver'])for(let s=0;s<40;s++)if(estimate(nothing(kind,s,12),SR).bpm)read++;assert.ok(read<=4,read+' of 80')});
test('very slow long notes: live following hears them once it has listened long enough',()=>{
  for(const bpm of [20,24,32]){const per=60/bpm,r=rng(5),x=Float32Array.from({length:30*SR},(_,i)=>{const t=i/SR,q=t%per;return r()*.0003+.1*Math.min(1,q/.15)*Math.exp(-q/per*1.2)*Math.min(1,(per-q)*8/per)*Math.sin(2*Math.PI*[220,262,330,196][Math.floor(t/per)%4]*t)});
    for(const end of [24,28]){const e=estimate(x.subarray((end-24)*SR,end*SR),SR,{lead:12});assert.ok(Math.abs(e.bpm/bpm-1)<.04&&e.confidence>=.37,bpm+' until '+end+': '+e.bpm+' '+e.confidence)}}});
test('slow long notes stay music: 20 to 48 BPM, loud and soft, quick and slow attacks, quiet and noisy rooms',()=>{
  const bad=[];let all=0;for(const bpm of [20,24,32,40,48])for(const gain of [.1,.03,.01])for(const attack of [.03,.15,.3])for(const hiss of [.002,.02]){
    const per=60/bpm,r=rng(bpm+attack*100),x=Float32Array.from({length:24*SR},(_,i)=>{const t=i/SR,q=t%per;return gain*(r()*hiss+Math.min(1,q/attack)*Math.exp(-q/per*1.2)*Math.min(1,(per-q)*8/per)*Math.sin(2*Math.PI*[220,262,330,196][Math.floor(t/per)%4]*t))}),e=estimate(x,SR,{lead:12});all++;
    if(!(e.bpm&&Math.abs(e.bpm/bpm-1)<.04&&e.confidence>=.37))bad.push([bpm,gain,attack,hiss,e.bpm,e.confidence].join('/'))}
  // known: 40 BPM with a quick attack and almost no hiss is still counted twice as fast, at any loudness
  assert.deepEqual(bad.filter(x=>!/^40\/[\d.]+\/0\.03\/0\.002\/80/.test(x)),[],bad.length+' of '+all);assert.ok(bad.length<=3,bad.length+' of '+all)});
