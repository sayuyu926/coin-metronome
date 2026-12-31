/* When the scenery surprises may appear: node --test tests/scene-eggs.test.cjs */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{director,eligible,LEVELS,KINDS}=require('../scene-eggs.js');
const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const SCENE={place:'forest',weather:'clear',night:false,pet:'cat',items:'coin',calm:false};
/* boxes per bar and per beat of the BPM, as the page counts them */
const METER={'3/4':[3,1],'4/4':[4,1],'6/8':[6,3],'2/2':[2,1],'5/8':[5,1],'7/8':[7,1],'9/8':[9,3],'12/8':[12,3],'1/4':[1,1],free:[1,1]};
function player(d,scene=SCENE){
  let t=0,n=0,cell=0;const p={d,scene,meter:'4/4',bpm:120,get t(){return t},
    play(bars,skip=0){const [cells,per]=METER[p.meter],free=p.meter==='free',len=60/p.bpm/per;for(let i=0;i<bars*(free?4:cells);i++){if(!skip||i%skip===0)d.beat({t,n,cell,cells,len,bpm:p.bpm,key:p.meter,free,scene:p.scene});t+=len;n++;cell=(cell+1)%cells}},
    stop(wait=5){d.stop();t+=wait;n=0;cell=0},jump(){t+=.37;cell=0},set(o){Object.assign(p,o);cell=0}};return p}
const run=(seed,level,meter,bpm,seconds)=>{const d=director({random:rng(seed)});d.level=level;d.log=[];const p=player(d);p.meter=meter;p.bpm=bpm;const [c,per]=METER[meter],bar=(meter==='free'?4:c)*60/bpm/per;p.play(Math.ceil(seconds/bar));return{log:d.log,bar,d}};

for(const level of ['low','mid'])for(const meter of ['3/4','4/4','6/8','7/8'])for(const bpm of [40,80,120,200])test(`${level} ${meter} at ${bpm}: first beat, phrase, cooldown, 1-2 bars`,()=>{
  const L=LEVELS[level];let total=0;
  for(let seed=1;seed<=4;seed++){const {log,bar}=run(seed,level,meter,bpm,3600);total+=log.length;let end=0,endBar=0;
    for(const e of log){const bars=e.cells/e.bar,no=Math.round(e.t/bar);
      assert.equal(e.cell,0);assert.ok(Math.abs(e.t/bar-no)<1e-6,'on a bar line');assert.equal(no%L.every,0,'every '+L.every+' bars');
      assert.ok(e.t-end>=L.sec-1e-6,'seconds '+(e.t-end));assert.ok(no-endBar>=L.bars,'bars');
      assert.ok(Number.isInteger(bars)&&(bars<=2||bar*bars/2<1.9),'length '+bars);end=e.t+bars*bar;endBar=no+bars}}
  const perHour=total/4;assert.ok(perHour>=6&&perHour<=3600/L.sec,perHour+' an hour')});
test('the same seed gives the same surprises, another seed gives others',()=>{const a=run(7,'low','4/4',120,1800).log,b=run(7,'low','4/4',120,1800).log,c=run(8,'low','4/4',120,1800).log;assert.ok(a.length>5);assert.deepEqual(a,b);assert.notDeepEqual(a,c)});
test('off, and reduced motion: never',()=>{assert.equal(run(1,'off','4/4',120,7200).log.length,0);const d=director({random:()=>0});d.log=[];const p=player(d,{...SCENE,calm:true});p.play(3000);assert.equal(d.log.length,0)});
test('medium comes more often than low',()=>{let a=0,b=0;for(let s=0;s<6;s++){a+=run(s,'low','4/4',100,3600).log.length;b+=run(s,'mid','4/4',100,3600).log.length}assert.ok(b>a*1.25,a+' '+b)});
test('switching off removes the one on screen at once, without a beat in between',()=>{
  for(const gone of [d=>{d.level='off'},d=>d.look({...SCENE,place:'river'}),d=>d.look({...SCENE,calm:true})]){const d=director({random:()=>0});const p=player(d);p.bpm=20;while(!d.egg)p.play(1);const n=d.egg.start;assert.ok(d.now(n,.5,1));gone(d);assert.equal(d.now(n,.5,1),null);assert.equal(d.egg,null)}
  const d=director({random:()=>0});const p=player(d);while(!d.egg)p.play(1);d.look(SCENE);d.level='mid';assert.ok(d.egg,'nothing changed for it: it stays')});
test('begun just before a jump was noticed: taken back, as if it had never been',()=>{
  for(const [late,counts] of [[.02,false],[.9,false],[1.1,true]]){const d=director({random:()=>0});d.level='mid';d.log=[];const p=player(d);p.play(16);p.play(.25);assert.ok(d.egg);const at=d.egg.t;d.stop(at+late);assert.equal(d.egg,null);d.log=[];p.play(5);
    assert.equal(d.log.length,counts?0:1,late+' s: '+(counts?'it was seen, the cooldown runs':'next phrase'))}
  const d=director({random:()=>0});const p=player(d);while(!d.egg)p.play(1);d.stop();assert.equal(d.egg,null)});
test('it ends at once when its own conditions no longer hold, and only then',()=>{
  const all=[];for(const place of ['forest','town','river'])for(const weather of ['clear','cloudy','fog','rain','storm','snow'])for(const night of [false,true])for(const pet of ['cat','none'])for(const items of ['coin','note'])for(const sky of [true,false])all.push({place,weather,night,pet,items,sky,calm:false});
  let ended=0,kept=0;for(const kind of Object.keys(KINDS))for(const from of all.filter((s,i)=>i%7===0&&KINDS[kind](s)))for(const to of all.filter((s,i)=>i%5===0))for(const how of ['look','beat']){
    const d=director({random:()=>.9}),p=player(d,from);p.bpm=20;d.force(kind);p.play(.25);assert.equal(d.egg?.kind,kind);const n=d.egg.start;if(how==='look')d.look(to);else{p.scene=to;p.play(.25)}
    const stays=to.place===from.place&&KINDS[kind](to);assert.equal(!!d.egg,stays,kind+' '+how+' '+JSON.stringify([from,to]));if(!stays)assert.equal(d.now(n,.5,1),null);stays?kept++:ended++}
  assert.ok(ended>500&&kept>100,ended+' '+kept)});
test('a seek over whole bars, where every beat falls into place again, starts a new phrase and keeps the cooldown',()=>{
  const d=director({random:()=>0});d.level='mid';d.log=[];const p=player(d);p.play(16);p.play(0);const before=d.log.length;d.stop();const t=p.t;p.play(4);assert.equal(d.log.length,before,'not before four bars at the new place');p.play(1);assert.equal(d.log.length,before+1);assert.ok(Math.abs(d.log.at(-1).t-t-8)<1e-6);
  d.stop();p.play(14);assert.equal(d.log.length,before+1,'8 bars and 30 s since the last one still count')});
test('pause: nothing is made up for, and a start waits for a full phrase',()=>{const d=director({random:()=>0});d.log=[];const p=player(d);p.play(23);assert.equal(d.log.length,0);p.stop(3600);
  const t=p.t;p.play(8);assert.equal(d.log.length,0,'not on the first beat after an hour of pause');p.play(1);assert.equal(d.log.length,1);assert.ok(Math.abs(d.log[0].t-t-16)<1e-6);
  p.stop();assert.equal(d.egg,null);assert.equal(d.now(3,0,1),null);p.play(9);assert.equal(d.log.length,1,'cooldown goes on after the pause')});
test('jump, tempo change and meter change start the phrase again',()=>{
  for(const change of [p=>p.jump(),p=>p.set({bpm:90}),p=>p.set({meter:'3/4'}),p=>p.set({meter:'6/8',bpm:80})]){const d=director({random:()=>0});d.log=[];const p=player(d);p.play(23);assert.equal(d.log.length,0);change(p);const t=p.t;p.play(9);assert.equal(d.log.length,1);const [c,per]=METER[p.meter];assert.ok(Math.abs(d.log[0].t-t-8*c*60/p.bpm/per)<1e-6)}});
test('a change in the middle ends the surprise',()=>{const d=director({random:()=>0});const p=player(d);while(!d.egg)p.play(1);p.set({bpm:150});p.play(1);assert.equal(d.egg,null)});
test('small steps of live following do not restart it',()=>{const d=director({random:()=>0});d.log=[];const p=player(d);for(let i=0;i<33;i++){p.bpm=120+(i%2?.8:-.8);const c=p.d;c;p.play(1)}assert.equal(d.log.length,1)});
test('dropped frames: the bar count survives',()=>{const d=director({random:()=>0});d.log=[];const p=player(d);p.play(64,2);assert.ok(d.log.length>=1);for(const e of d.log)assert.equal(Math.round(e.t/2)%8,0)});
test('short bars are never a flicker, free time counts fours',()=>{for(const m of ['1/4','2/2','free'])for(const bpm of [40,120,300]){const {log,bar}=run(3,'mid',m,bpm,1800);assert.ok(log.length>3,m+bpm);for(const e of log){const s=e.cells/e.bar*bar;assert.ok(s>=1.9&&s<=12.1,m+' '+bpm+' '+s)}}});
test('only what fits the scene, never the same twice in a row',()=>{
  const at=o=>eligible({...SCENE,sky:true,...o});
  assert.ok(!at({place:'town'}).some(k=>['butterfly','squirrel','leaves','rabbit','ducks','dragonfly','spirit','lantern'].includes(k)));
  assert.ok(!at({}).some(k=>['passer','stray','pigeons','ducks','dragonfly','star','spirit','lantern'].includes(k)));
  assert.ok(!at({place:'river'}).some(k=>['passer','stray','pigeons','squirrel','leaves','spirit'].includes(k)));
  assert.ok(at({night:true}).includes('star')&&!at({night:true,weather:'storm'}).includes('star')&&!at({night:true,sky:false}).includes('star')&&!at({}).includes('star'));
  assert.ok(!at({pet:'none'}).includes('pet')&&!at({items:'note'}).includes('treasure'));
  const seen=new Set();for(const place of ['forest','town','river'])for(const night of [true,false])for(const weather of ['clear','cloudy','rain','storm','snow','fog']){const l=at({place,night,weather});assert.ok(l.length>=3);l.forEach(k=>seen.add(k))}assert.deepEqual([...seen].sort(),Object.keys(KINDS).sort());
  const {log}=run(5,'mid','4/4',120,7200);for(let i=1;i<log.length;i++)assert.notEqual(log[i].kind,log[i-1].kind);assert.ok(new Set(log.map(e=>e.kind)).size>=6)});
test('progress follows the beat',()=>{const d=director({random:()=>0});const p=player(d);p.play(24);assert.equal(d.egg,null);p.play(1);const e=d.egg;assert.ok(e);
  assert.equal(d.now(e.start,0,1).p,0);assert.equal(d.now(e.start+1,.5,1).beat,1.5);assert.equal(d.now(e.start+e.cells,0,1),null);assert.equal(d.now(e.start-1,.9,1),null)});
test('eight hours: cheap, and nothing piles up',()=>{const t=process.hrtime.bigint(),{log}=run(9,'mid','4/4',200,28800),ms=Number(process.hrtime.bigint()-t)/1e6;assert.ok(ms<1500,ms+' ms for 96000 beats');assert.ok(log.length>300)});
