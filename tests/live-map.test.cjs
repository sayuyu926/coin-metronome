/* node --test tests/live-map.test.cjs */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {record,decide}=require('../live-map.js');require('../timeline-core.js');
const est=(bpm,from,to,o={})=>({bpm,meter:'4/4',unit:'q',anchor:from,confidence:.8,meterConfidence:.7,from,to,...o});
const cover=(m,d)=>{let t=0;for(const s of m.sections){assert.ok(Math.abs(s.start-t)<.01,'gap at '+t);assert.ok(s.end>s.start);t=s.end}assert.ok(Math.abs(t-d)<.01)};
const at=(m,t)=>m.sections.find(s=>t>=s.start&&t<s.end);
const listen=(map,run,bpm,a,b,o={})=>{for(let t=a+8;t<=b;t+=3)({map,run}=record(map,est(bpm,Math.max(a,t-12),t,o),{duration:240,run}));return {map,run}};
test('first estimate does not claim the whole video',()=>{const {map}=record(null,est(120,30,42),{duration:240});cover(map,240);assert.equal(at(map,35).live,true);assert.equal(at(map,10).unheard,true);assert.equal(at(map,200).unheard,true);assert.equal(at(map,200).confidence,0);assert.deepEqual(map.observed,[[30,42]])});
test('continuous listening stays one section',()=>{const {map}=listen(null,null,120,0,60);cover(map,240);assert.equal(map.sections.filter(s=>s.live).length,1);assert.ok(at(map,50).live)});
test('a tempo change starts a new section and leaves the old one alone',()=>{let r=listen(null,null,96,0,40);r=record(r.map,est(132,34,46,{meter:'3/4'}),{duration:240,run:r.run});cover(r.map,240);assert.equal(at(r.map,20).bpm,96);assert.equal(at(r.map,44).bpm,132);const s=at(r.map,44).start;assert.ok(s>34&&s<46)});
test('jumping back only rewrites what is heard again',()=>{let r=listen(null,null,96,0,40);r=listen(r.map,null,140,100,140);const later={...at(r.map,120)};r=listen(r.map,null,100,10,24);cover(r.map,240);assert.deepEqual([at(r.map,120).bpm,at(r.map,120).start,at(r.map,120).end],[later.bpm,later.start,later.end]);assert.ok(at(r.map,70).unheard);assert.equal(at(r.map,5).bpm,96)});
test('hand-edited and imported sections always win',()=>{for(const flag of [{manual:true},{}]){const map={duration:240,sections:[{start:0,end:20,bpm:80,meter:'4/4',unit:'q',anchor:0,live:true},{start:20,end:60,bpm:77,meter:'5/4',unit:'q',anchor:20,...flag},{start:60,end:240,bpm:80,meter:'4/4',unit:'q',anchor:0,unheard:true}]};const r=listen(map,null,150,10,90);cover(r.map,240);const s=at(r.map,40);assert.deepEqual([s.bpm,s.meter,s.start,s.end],[77,'5/4',20,60]);assert.equal(at(r.map,80).live,true)}});
test('live flags survive the timeline module',()=>{const {map}=record(null,est(120,30,42),{duration:240}),n=globalThis.RhythmTimeline.normalize(map,{duration:240});assert.ok(n.sections[0].unheard&&n.sections[1].live);assert.deepEqual(n.observed,[[30,42]])});
test('unknown length grows with the music',()=>{let r=record(null,est(120,0,10));r=record(r.map,est(120,1,13),{run:r.run});cover(r.map,13);assert.equal(r.map.sections.length,1)});
test('unsure meter keeps meter and pulse unit together',()=>{const s={},cur={meter:'4/4',unit:'q'},ok=()=>true;let d=decide(s,{meter:'6/8',unit:'dq',meterConfidence:.3,anchorIsDownbeat:true},cur,ok);assert.deepEqual([d.meter,d.unit,d.downbeat],['4/4','q',false]);d=decide(s,{meter:'6/8',unit:'dq',meterConfidence:.6},cur,ok);assert.equal(d.meter,'4/4');d=decide(s,{meter:'6/8',unit:'dq',meterConfidence:.6},cur,ok);assert.deepEqual([d.meter,d.unit],['6/8','dq'])});
test('a guessed meter is corrected once confirmed, and never replaces a confirmed one',()=>{
  let r=record(null,est(100,0,9,{meter:'5/4',guess:true}),{duration:240});r=record(r.map,est(100,0,12),{duration:240,run:r.run});assert.equal(r.map.sections.filter(s=>s.live).length,1);assert.equal(at(r.map,3).meter,'4/4');assert.ok(!at(r.map,3).guess);
  r=record(r.map,est(101,2,11,{meter:'3/4',guess:true}),{duration:240});assert.equal(at(r.map,6).meter,'4/4');cover(r.map,240)});
test('sound missing in the middle of a run is not counted as heard',()=>{
  let r=record(null,est(120,0,12,{confidence:.9}),{duration:120});r=record(r.map,est(120,60,72,{confidence:.9}),{duration:120,run:r.run});cover(r.map,120);
  assert.deepEqual(r.map.observed,[[0,12],[60,72]]);assert.ok(at(r.map,5).live&&at(r.map,65).live);for(const t of [13,30,59,80])assert.ok(at(r.map,t).unheard,'heard at '+t);assert.deepEqual(r.run,{from:60,to:72})});
test('after a restart the overlap joins, a real gap does not',()=>{
  let r=listen(null,null,120,0,30);r=record(r.map,est(120,29,41),{duration:240,run:r.run});assert.equal(r.map.observed.length,1);
  r=record(r.map,est(120,50,60),{duration:240,run:null});assert.equal(r.map.observed.length,2);assert.ok(at(r.map,45).unheard)});
test('unconfirmed, silent and heard marks survive save, export and reload',()=>{
  globalThis.window=globalThis;require('../map-ui.js');const n=globalThis.RhythmMapUI.normalizeMap,map={duration:60,live:true,observed:[[0,20],[30,40]],sections:[{start:0,bpm:100,meter:'4/4',unit:'q',anchor:0,live:true,guess:true},{start:20,bpm:100,meter:'4/4',unit:'q',anchor:0,unheard:true},{start:30,bpm:100,meter:'4/4',unit:'q',anchor:0,live:true},{start:40,bpm:100,meter:'4/4',unit:'q',anchor:0,silent:true}]};
  const again=globalThis.RhythmTimeline.normalize(n(JSON.parse(JSON.stringify(n(map,{duration:60}))),{duration:60}),{duration:60});
  assert.deepEqual(again.sections.map(s=>[!!s.guess,!!s.unheard,!!s.live,!!s.silent]),[[true,false,true,false],[false,true,false,false],[false,false,true,false],[false,false,false,true]]);
  assert.deepEqual(again.observed,map.observed);assert.equal(again.live,true);
  assert.deepEqual(n({...map,observed:[['x',3],[5,2],null,[50,900]]},{duration:60}).observed,[[50,60]])});
test('a correction made while listening goes on with the same music, up to the next known part',()=>{
  const {extend}=require('../live-map.js');let r=listen(null,null,100,0,20);r.map.sections[0]={...r.map.sections[0],bpm:90,manual:true};delete r.map.sections[0].live;
  let x=extend(r.map,r.run,23,240);cover(x.map,240);assert.deepEqual([at(x.map,22).bpm,at(x.map,22).manual,at(x.map,30).unheard],[90,true,true]);assert.deepEqual(x.map.observed,[[0,23]]);
  assert.equal(extend(x.map,null,30,240),null);assert.equal(extend(listen(null,null,100,0,20).map,{from:0,to:20},23,240),null);
  const far=listen(x.map,null,140,40,60).map;x=extend(far,{from:0,to:23},50,240);cover(x.map,240);assert.equal(at(x.map,39).bpm,90);assert.equal(at(x.map,45).bpm,140)});
test('a correction does not bridge a long stretch without usable estimates',()=>{
  const {extend}=require('../live-map.js');let r=record(null,est(100,0,15),{});r.map.sections[0]={...r.map.sections[0],bpm:87,manual:true};delete r.map.sections[0].live;
  let x=extend(r.map,r.run,18,0,6);assert.deepEqual(x.map.observed,[[0,18]]);
  assert.equal(extend(x.map,x.run,66,0,54),null); // 21-63 s: confidence .2 only
  const y=record(x.map,est(100,54,66,{confidence:.9}),{run:x.run});cover(y.map,66);
  assert.deepEqual(y.map.observed,[[0,18],[54,66]]);assert.deepEqual([at(y.map,10).manual,at(y.map,10).bpm],[true,87]);assert.ok(at(y.map,30).unheard&&at(y.map,60).live)});
test('random listening never breaks the timeline',()=>{let seed=7;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;for(let k=0;k<200;k++){let map=null,run=null,t=0;for(let i=0;i<30;i++){if(r()<.2){t=r()*200;run=null}const from=t;t=Math.min(240,t+8+r()*6);if(t-from<1){t=0;run=null;continue}({map,run}=record(map,est(60+Math.floor(r()*5)*20,Math.max(run?run.from:from,t-12),t,{meter:r()<.5?'4/4':'3/4'}),{duration:240,run}));if(map&&r()<.1){const s=map.sections[Math.floor(r()*map.sections.length)];s.manual=true;delete s.live;delete s.unheard}cover(map,240)}}});
test('a doubtful speed keeps its other candidate in the timeline',()=>{let map=null,run=null;for(let t=12;t<=21;t+=3)({map,run}=record(map,{bpm:104,alt:208,meter:'4/4',unit:'q',anchor:0,confidence:.5,meterConfidence:.6,from:t-12,to:t},{run}));
  assert.equal(map.sections.length,1);assert.equal(map.sections[0].alt,208);assert.equal(map.sections[0].confidence,.5)});
