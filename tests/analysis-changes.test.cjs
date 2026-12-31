/* node --test tests/analysis-changes.test.cjs   Counterexamples from the first review of PR #5, with change points. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {build,P,random,changes,returns}=require('./rhythm-synth.cjs'),{analyzeTrack,estimate}=require(process.env.ANALYSIS?path.resolve(process.env.ANALYSIS):'../analysis-v2.js');
const run=async parts=>{const c=build(parts);return {c,r:await analyzeTrack(c.samples,c.sr)}};
const check=(name,parts,slack=.1)=>test(name,async()=>{const {c,r}=await run(parts),say=JSON.stringify(r.sections.map(s=>[s.start,s.bpm,s.meter]));
  assert.equal(r.sections.length,parts.length,say);r.sections.forEach((s,i)=>{const t=c.truth[i];assert.ok(Math.abs(s.bpm/t.bpm-1)<.01,say);assert.equal(s.meter,t.meter,say);if(i)assert.ok(Math.abs(s.start-t.start)<=slack,say)})});
const q=(bpm,bars,o)=>P(bpm,'4/4',4,bars,o);
check('80 > 160 > 80',[q(80,8),q(160,16),q(80,8)]);
check('160 > 80 > 160',[q(160,16),q(80,8),q(160,16)]);
check('80 > 160',[q(80,8),q(160,16)]);
check('160 > 80',[q(160,16),q(80,8)]);
check('same speed 4/4 > 12/8',[q(84,10),P(84,'12/8',4,10)]);
check('same speed 12/8 > 4/4',[P(76,'12/8',4,8),q(76,8,{sub:1})]);
check('same speed 6/8 > 12/8',[P(76,'6/8',2,16),P(76,'12/8',4,8)]);
check('same speed 3/4 > 4/4',[P(110,'3/4',3,14),q(110,12)]);
// 2/4 and 4/4 differ only in every other bar line: the place is accepted within two bars
check('same speed 2/4 > 4/4',[P(100,'2/4',2,20),q(100,10)],2.5);
// second review
const x=(bpm,bars)=>P(bpm,'6/8',2,bars),t=(bpm,bars)=>P(bpm,'12/8',4,bars);
check('compound 6/8 88 > 176',[x(88,18),x(176,36)]);
check('compound 6/8 176 > 88',[x(176,36),x(88,18)]);
check('compound 6/8 88 > 176 > 88',[x(88,18),x(176,36),x(88,18)]);
check('compound 12/8 70 > 140',[t(70,7),t(140,14)]);
check('compound 9/8 80 > 160',[P(80,'9/8',3,11),P(160,'9/8',3,22)]);
for(const b of [80,84,96,100]){check('4/4 > 12/8 > 4/4 at '+b,[q(b,10),t(b,10),q(b,10)]);check('12/8 > 4/4 > 12/8 at '+b,[t(b,10),q(b,10),t(b,10)])}
check('uneven lengths 4/4 > 12/8 > 4/4',[q(96,20),t(96,5),q(96,8)]);
check('there and back twice',[q(90,8),t(90,8),q(90,8),t(90,8)]);
check('4/4 > 3/4 > 4/4',[q(110,12),P(110,'3/4',3,14),q(110,12)]);
for(const b of [190,208,240,280,300])test('very fast 4/4 '+b+': right speed, not sure, half offered',async()=>{const {r}=await run([q(b,32)]),s=r.sections[0];
  assert.equal(r.sections.length,1);assert.ok(Math.abs(s.bpm/b-1)<.01&&s.meter==='4/4',JSON.stringify(s));assert.ok(s.confidence<=.5&&Math.abs(s.alt/b*2-1)<.01,JSON.stringify(s))});
test('hiss in a pause is a pause',async()=>{const c=build([q(96,8),q(96,10,{silent:1}),q(96,8)],{noise:.003}),r=await analyzeTrack(c.samples,c.sr);
  assert.deepEqual(r.sections.map(s=>!!s.silent),[false,true,false]);assert.ok(!r.beats.some(t=>t>21&&t<45))});
test('soft music is not a pause',async()=>{const c=build([q(96,8),q(96,10),q(96,8)]);const a=Math.round(20.15*c.sr),b=Math.round(45.15*c.sr);for(let i=a;i<b;i++)c.samples[i]*=.08;const r=await analyzeTrack(c.samples,c.sr);
  assert.ok(!r.sections.some(s=>s.silent),JSON.stringify(r.sections));assert.ok(r.beats.filter(t=>t>21&&t<45).length>30)});
test('one bar between two pauses is heard, but not judged',async()=>{
  const z=n=>q(96,n,{silent:1}),{r}=await run([q(96,8),z(4),q(96,1),z(4),q(96,8)]),m=r.sections.find(s=>s.start<31&&s.end>31);
  assert.ok(!m.silent&&m.guess&&m.start<30.2&&m.end>32&&m.end<34,JSON.stringify(r.sections));assert.equal(r.beats.filter(t=>t>30&&t<32.7).length,4);assert.deepEqual(r.sections.map(s=>!!s.silent),[false,true,false,true,false])});
test('louder off-beats alone are not double speed',async()=>{const {r}=await run([q(90,8),q(90,10,{sub:1,subGain:.42}),q(90,8)]);assert.ok(r.sections.every(s=>Math.abs(s.bpm-90)<1),JSON.stringify(r.sections))});
test('a long silence is marked, claims nothing and adds no observed beats',async()=>{
  const {r}=await run([q(96,8),q(96,10,{silent:1}),q(96,8)]),[a,b,c]=r.sections;assert.equal(r.sections.length,3);
  assert.deepEqual([a.silent,b.silent,c.silent],[undefined,true,undefined]);assert.deepEqual([b.confidence,b.meterConfidence],[0,0]);assert.ok(Math.abs(b.bpm-96)<1&&b.start<21&&Math.abs(c.start-45.15)<.1);
  assert.ok(a.meterConfidence>.55&&c.meterConfidence>.55);assert.ok(!r.beats.some(t=>t>21&&t<45),'beats inside the silence')});
/* Third review: two bars in another meter must not vanish into a sure answer; hiss is not music; fast music live. */
for(const opt of [{},{jitter:.008,vary:.12,noise:.008,chords:.05}])for(const [a,b] of [['4/4','12/8'],['12/8','4/4']])test(`${a} with two bars of ${b}${opt.noise?', played by hand':''}`,async()=>{
  const c=build([P(90,a,4,10),P(90,b,4,2),P(90,a,4,10)],opt),r=await analyzeTrack(c.samples,c.sr),s=r.sections;assert.equal(s.length,3,JSON.stringify(s));
  assert.deepEqual([s[0].meter,s[2].meter],[a,a]);assert.ok(s[1].meterConfidence<.55,'too short to be sure');for(const i of [1,2])assert.ok(Math.abs(s[i].start-c.truth[i].start)<.75,s[i].start+' '+c.truth[i].start)});
for(const opt of [{},{jitter:.008,vary:.12,noise:.008,chords:.05}])test('4/4 with two bars of 3/4 is not reported as surely 4/4 all the way'+(opt.noise?', played by hand':''),async()=>{
  const c=build([P(90,'4/4',4,10),P(90,'3/4',3,2),P(90,'4/4',4,10)],opt),{sections:s}=await analyzeTrack(c.samples,c.sr);assert.ok(s.length>1||s[0].meterConfidence<.55&&s[0].guess,JSON.stringify(s))});
for(const noise of [.01,.02,.03,.06])test(`25 s of nothing but hiss (${noise}) between music: no beats, no confidence`,async()=>{
  const c=build([P(96,'4/4',4,10),P(96,'4/4',4,10,{silent:1}),P(96,'4/4',4,10)],{noise}),r=await analyzeTrack(c.samples,c.sr),s=r.sections;assert.deepEqual(s.map(x=>!!x.silent),[false,true,false],JSON.stringify(s));
  assert.equal(s[1].confidence,0);assert.equal(r.beats.filter(t=>t>25.5&&t<50).length,0);assert.ok(Math.abs(s[2].bpm-96)<1);
  const full=build([P(96,'4/4',4,30)],{noise}),q=await analyzeTrack(full.samples,full.sr);assert.ok(!q.sections.some(x=>x.silent),'music in the same hiss is still heard')});
for(const bpm of [190,208,240,300])test(`live window at ${bpm}: the right speed is at least offered`,()=>{const c=build([P(bpm,'4/4',4,Math.ceil(bpm/16))]),e=estimate(c.samples.subarray(0,12*c.sr),c.sr);
  assert.ok([e.bpm,e.alt].some(x=>x&&Math.abs(x/bpm-1)<.02),JSON.stringify([e.bpm,e.alt]))});
/* Codex review of da69abf: the evidence decides, not the number of seconds. */
for(const bpm of [130,140,160,180])for(const [a,b] of [['4/4','12/8'],['12/8','4/4']])test(`${bpm} BPM: ${a} with two bars of ${b}`,async()=>{const c=build([P(bpm,a,4,10),P(bpm,b,4,2),P(bpm,a,4,10)]),{sections:s}=await analyzeTrack(c.samples,c.sr),say=JSON.stringify(s);
  assert.equal(s.length,3,say);assert.deepEqual([s[0].meter,s[2].meter],[a,a],say);assert.ok(s.every(x=>Math.abs(x.bpm/bpm-1)<.01),say);for(const i of [1,2])assert.ok(Math.abs(s[i].start-c.truth[i].start)<.1,say)});
for(const [name,x] of [['random 5090',random(5090)],['changes 7142',changes(7142)]])test('noise at high speed is not a change of meter: '+name,async()=>assert.equal((await analyzeTrack(x.samples,x.sr)).sections.length,x.truth.length));
test('live window at 96 with soft eighths offers no other speed',()=>{const c=build([P(96,'4/4',4,6,{sub:1})]);assert.equal(estimate(c.samples,c.sr).alt,undefined)});
/* Third review: the middle of each part was right while whole stretches of it were not. Looked at every half second. */
for(const [name,make,seed] of [['4/4 > 6/8 at 90',changes,7004],['4/4 > 6/8 at 91, change 6.6 s early',changes,7098],['4/4 > 6/8 at 76, no change found',changes,7116],['4/4 > 6/8 at 103',changes,12041],['9/8 > 4/4 at 79, last seconds doubled',changes,7058],['9/8 > 4/4 at 74, last seconds doubled',changes,12142],['3/4 > 9/8 at 79',changes,12000],
  ['6/8 75 > 150 > 75, never came back',returns,9059],['12/8 170 > 85, 4/4 in between',returns,9010],['12/8 85 > 170, 4/4 in between',returns,9019],['9/8 70 > 140 > 70, 105 in between',returns,9027],['3/4 > 9/8 > 3/4, all read as 9/8',returns,9067]])
  test('all the way through: '+name,async()=>{const c=make(seed),r=await analyzeTrack(c.samples,c.sr),say=JSON.stringify(r.sections.map(s=>[s.start,s.bpm,s.meter,s.confidence,s.meterConfidence]));
    assert.equal(r.sections.length,c.truth.length,say);c.truth.forEach((t,i)=>{if(i)assert.ok(Math.abs(r.sections[i].start-t.start)<.1,'boundary '+t.start+' '+say);
      for(let at=t.start+.2;at<t.end-.2;at+=.5){const s=r.sections.find(x=>at>=x.start&&at<x.end);assert.ok(Math.abs(s.bpm/t.bpm-1)<.02&&s.meter===t.meter,at+' s: '+say)}})});
test('two bars of another meter: shown as a section whose meter needs a check',async()=>{for(const [bpm,...m] of [[90,'4/4',4,'12/8',4],[140,'4/4',4,'12/8',4],[130,'12/8',4,'4/4',4]]){const c=build([P(bpm,m[0],m[1],10),P(bpm,m[2],m[3],2),P(bpm,m[0],m[1],10)]),r=await analyzeTrack(c.samples,c.sr);
  assert.deepEqual(r.sections.map(s=>!!s.guess),[false,true,false],JSON.stringify(r.sections))}});
