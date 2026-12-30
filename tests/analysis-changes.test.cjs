/* node --test tests/analysis-changes.test.cjs   Counterexamples from the first review of PR #5, with change points. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {build,P}=require('./rhythm-synth.cjs'),{analyzeTrack}=require(process.env.ANALYSIS?path.resolve(process.env.ANALYSIS):'../analysis-v2.js');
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
test('louder off-beats alone are not double speed',async()=>{const {r}=await run([q(90,8),q(90,10,{sub:1,subGain:.42}),q(90,8)]);assert.ok(r.sections.every(s=>Math.abs(s.bpm-90)<1),JSON.stringify(r.sections))});
test('a long silence is marked, claims nothing and adds no observed beats',async()=>{
  const {r}=await run([q(96,8),q(96,10,{silent:1}),q(96,8)]),[a,b,c]=r.sections;assert.equal(r.sections.length,3);
  assert.deepEqual([a.silent,b.silent,c.silent],[undefined,true,undefined]);assert.deepEqual([b.confidence,b.meterConfidence],[0,0]);assert.ok(Math.abs(b.bpm-96)<1&&b.start<21&&Math.abs(c.start-45.15)<.1);
  assert.ok(a.meterConfidence>.55&&c.meterConfidence>.55);assert.ok(!r.beats.some(t=>t>21&&t<45),'beats inside the silence')});
