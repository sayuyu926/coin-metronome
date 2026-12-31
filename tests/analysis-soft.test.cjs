/* Slow, quiet and softly begun music, next to its counter-examples:   node --test tests/analysis-soft.test.cjs */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{play,grid,nothing,NOISE}=require('./soft-synth.cjs'),{analyzeTrack,estimate}=require('../analysis-v2.js');
const SR=11025,near=(x,b)=>!!x&&Math.abs(x/b-1)<.04,P=(bpm,o={})=>({bpm,meter:'4/4',beats:4,bars:Math.ceil(Math.max(28,960/bpm)*bpm/240),...o});
for(const bpm of [24,32,40,48,60,72,96,120])test(bpm+' BPM: read as it is, whole file and live',async()=>{
  for(const [att,snr] of [[.04,25],[.08,60],[.15,15]]){const c=grid(bpm,1,att,snr,3),r=await analyzeTrack(c.samples,SR),e=estimate(c.samples.slice(0,24*SR),SR,{lead:12}),say=`${bpm}, attack ${att}, ${snr} dB: `+JSON.stringify(r.sections);
    // twice the speed may only be offered with a warning
    assert.ok(near(r.bpm,bpm)||r.confidence<=.5&&near(r.bpm,bpm*2),say);assert.ok(near(e.bpm,bpm)||e.confidence<=.5,say+' live '+e.bpm+' '+e.confidence);assert.ok(r.sections.every(s=>!s.silent),say)}});
test('the same recording, a hundred times softer: the same answer',async()=>{for(const bpm of [40,96]){const all=[];for(const gain of [1,.1,.01]){const r=await analyzeTrack(grid(bpm,gain,.06,25).samples,SR);all.push(JSON.stringify([Math.round(r.bpm),r.meter,r.beats.length,r.sections.length]))}assert.equal(new Set(all).size,1,all.join(' '))}});
test('loud, soft, loud: the soft part is music',async()=>{for(const voice of ['wind','strings','piano']){const c=play([P(84),P(84,{gain:.1}),P(84)],{voice,snr:40,seed:2,busy:.2}),r=await analyzeTrack(c.samples,SR);assert.ok(r.sections.every(s=>!s.silent&&near(s.bpm,84)),voice+JSON.stringify(r.sections))}});
test('no music: no tempo, and silence is told from sound without a beat',async()=>{for(const k of NOISE)for(const seed of [901,902]){const x=nothing(k,seed),r=await analyzeTrack(x,SR);assert.equal(r.bpm,null,k);assert.equal(r.beats.length,0,k);assert.equal(!!r.sections[0].hush,k==='silence',k);assert.equal(estimate(x.subarray(0,24*SR),SR,{lead:12}).bpm,null,k)}});
test('lead: beats and first beat are counted from after it',()=>{const c=grid(96,1,.04,40),a=estimate(c.samples.slice(0,24*SR),SR,{lead:12}),truth=c.truth[0].beats.map(t=>t-12);assert.ok(near(a.bpm,96)&&a.duration<=12.1);for(const b of a.beats)assert.ok(b>=0&&b<12.1&&truth.some(t=>Math.abs(t-b)<.13),b)});
