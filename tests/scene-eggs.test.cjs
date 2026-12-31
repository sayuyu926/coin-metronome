/* When the scenery surprises may appear: node --test tests/scene-eggs.test.cjs */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{director,eligible,span,LEVELS,FIRST,REST,WHERE,KINDS}=require('../scene-eggs.js');
const rng=s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const SCENE={place:'forest',weather:'clear',night:false,pet:'cat',items:'coin',calm:false};
/* boxes per bar and per beat of the BPM, as the page counts them */
const METER={'3/4':[3,1],'4/4':[4,1],'6/8':[6,3],'2/2':[2,1],'5/8':[5,1],'7/8':[7,2],'9/8':[9,3],'12/8':[12,3],'1/4':[1,1],free:[1,1]};
function player(d,scene=SCENE){
  let t=0,n=0,cell=0;const p={d,scene,meter:'4/4',bpm:120,get t(){return t},
    play(bars,skip=0){const [cells,per]=METER[p.meter],free=p.meter==='free',len=60/p.bpm/per;for(let i=0;i<bars*(free?4:cells);i++){if(!skip||i%skip===0)d.beat({t,n,cell,cells,len,per,bpm:p.bpm,key:p.meter,free,scene:p.scene});t+=len;n++;cell=(cell+1)%cells}},
    stop(wait=5){d.stop();t+=wait;n=0;cell=0},jump(){t+=.37;cell=0},set(o){Object.assign(p,o);cell=0}};return p}
const run=(seed,level,meter,bpm,seconds)=>{const d=director({random:rng(seed)});d.level=level;d.log=[];const p=player(d);p.meter=meter;p.bpm=bpm;const [c,per]=METER[meter],len=60/bpm/per,bar=(meter==='free'?1:c)*len;p.play(Math.ceil(seconds/(meter==='free'?4:1)/bar));return{log:d.log,bar,len,per,d}};
const BPMS=[20,40,60,81,120,200,300],METERS=['3/4','4/4','6/8','7/8','9/8','12/8','free'];

for(const level of ['low','mid','high'])for(const meter of METERS)test(`${level} ${meter}, 20 to 300 BPM: first one, gaps, first beat, length`,()=>{
  const [lo,hi]=LEVELS[level];
  for(const bpm of BPMS)for(let seed=1;seed<=3;seed++){const {log,bar,len,per}=run(seed,level,meter,bpm,1800),say=`${bpm} seed ${seed}: `;let end=0;
    assert.ok(log.length>=1800/(hi+bar+6)-2,say+log.length);
    log.forEach((e,i)=>{const gap=e.t-end,[a,b]=i?[lo,hi]:FIRST,sec=e.cells*len;
      assert.equal(e.cell,0);assert.equal(e.first,!i);assert.ok(Math.abs(e.t/bar-Math.round(e.t/bar))<1e-6,say+'on a bar line');
      // inside the range; a bar that is longer than the range may only be waited for
      assert.ok(gap>=a-1e-6&&gap<=Math.max(b,a+bar)+1e-6,say+'gap '+gap);
      assert.ok(sec>=1.99&&sec<=6.01,say+'lasts '+sec);assert.ok(Number.isInteger(+(e.cells*len/bar).toFixed(6))||bar>6&&Number.isInteger(e.cells/per),say+'whole bars, or whole beats of a very slow one: '+e.cells);end=e.t+sec})}});
test('the gaps are spread over the whole range',()=>{for(const [level,[lo,hi]] of Object.entries(LEVELS).filter(x=>x[1])){const g=[];for(let s=1;s<9;s++){const {log,len}=run(s,level,'4/4',200,3600);for(let i=1;i<log.length;i++)g.push(log[i].t-log[i-1].t-log[i-1].cells*len)}
  const q=[0,0,0,0];g.forEach(x=>q[Math.min(3,Math.floor((x-lo)/(hi-lo)*4))]++);assert.ok(Math.min(...q)>g.length/4*.6,level+' '+q);assert.ok(new Set(g.map(x=>x.toFixed(2))).size>5)}});
test('the same seed gives the same surprises, another seed gives others',()=>{const a=run(7,'low','4/4',120,1800).log,b=run(7,'low','4/4',120,1800).log,c=run(8,'low','4/4',120,1800).log;assert.ok(a.length>5);assert.deepEqual(a,b);assert.notDeepEqual(a,c)});
test('off, and reduced motion: never',()=>{assert.equal(run(1,'off','4/4',120,7200).log.length,0);const d=director({random:()=>0});d.log=[];const p=player(d,{...SCENE,calm:true});p.play(3000);assert.equal(d.log.length,0)});
test('one first surprise in a practice: pauses, settings and tempo do not bring another',()=>{
  let now=0;const d=director({random:()=>.5,clock:()=>now});d.log=[];const p=player(d);
  p.play(3);p.stop();p.play(2);p.set({bpm:90});p.play(1);p.set({bpm:120});assert.equal(d.log.length,0,'under ten seconds so far');p.play(4);assert.equal(d.log.length,1);assert.ok(d.log[0].first&&d.log[0].played>=10&&d.log[0].played<=15,'counted over the pause: '+d.log[0].played);
  p.play(3);const at=p.t;for(const change of [()=>p.stop(),()=>p.set({bpm:100}),()=>{d.level='off';p.play(1);d.level='mid'},()=>{d.level='low'},()=>p.set({meter:'3/4'}),()=>{now+=REST-1;p.stop()},()=>p.jump()]){change();p.play(2)}
  assert.equal(d.log.length,1,'not again within '+(p.t-at)+' s');while(d.log.length<2)p.play(1);assert.ok(!d.log[1].first&&d.log[1].played>=40);
  // ten minutes without playing: a new practice
  p.play(4);p.stop();now+=REST;p.play(9);assert.equal(d.log.length,3);assert.ok(d.log[2].first&&d.log[2].played>=10&&d.log[2].played<=15);
  // off at the start: the first one comes ten to fifteen seconds after it is switched on
  const q=director({random:()=>.5});q.log=[];q.level='off';const w=player(q);w.play(40);q.level='low';w.play(5);assert.equal(q.log.length,0);w.play(4);assert.equal(q.log.length,1);assert.ok(q.log[0].first)});
test('another level only moves the next one',()=>{const d=director({random:()=>.5});d.level='low';const p=player(d);while(!d.egg)p.play(1);while(d.egg)p.play(1);const a=d.due();d.level='mid';const b=d.due();d.level='high';const c=d.due();assert.ok(a>b&&b>c,[a,b,c].join());d.level='low';assert.equal(d.due(),a);d.level='off';assert.equal(d.due(),Infinity)});
test('switching off removes the one on screen at once, without a beat in between',()=>{
  for(const gone of [d=>{d.level='off'},d=>d.look({...SCENE,place:'river'}),d=>d.look({...SCENE,calm:true})]){const d=director({random:()=>0});const p=player(d);p.bpm=20;while(!d.egg)p.play(.25);const n=d.egg.start;assert.ok(d.now(n,.5,1));gone(d);assert.equal(d.now(n,.5,1),null);assert.equal(d.egg,null)}
  const d=director({random:()=>0});const p=player(d);while(!d.egg)p.play(1);d.look(SCENE);d.level='mid';assert.ok(d.egg,'nothing changed for it: it stays')});
test('begun just before a jump was noticed: taken back, as if it had never been',()=>{
  for(const [late,counts] of [[.02,false],[.9,false],[1.1,true]]){const d=director({random:()=>0});d.level='mid';d.log=[];const p=player(d);while(!d.egg)p.play(.25);assert.equal(d.log.length,1);const at=d.egg.t;d.stop(at+late);assert.equal(d.egg,null);d.log=[];p.jump();p.play(3);
    assert.equal(d.log.length,counts?0:1,late+' s: '+(counts?'it was seen, the time counts from here':'comes after one whole bar'));if(!counts)assert.ok(d.log[0].first,'still the first one')}
  const d=director({random:()=>0});const p=player(d);while(!d.egg)p.play(1);d.stop();assert.equal(d.egg,null)});
test('it ends at once when its own conditions no longer hold, and only then',()=>{
  const all=[];for(const place of ['forest','town','river'])for(const weather of ['clear','cloudy','fog','rain','storm','snow'])for(const night of [false,true])for(const pet of ['cat','none'])for(const items of ['coin','note'])for(const sky of [true,false])all.push({place,weather,night,pet,items,sky,calm:false});
  let ended=0,kept=0;for(const kind of Object.keys(KINDS))for(const from of all.filter((s,i)=>i%7===0&&KINDS[kind](s)))for(const to of all.filter((s,i)=>i%5===0))for(const how of ['look','beat']){
    const d=director({random:()=>.9}),p=player(d,from);p.bpm=20;d.force(kind);p.play(.25);assert.equal(d.egg?.kind,kind);const n=d.egg.start;if(how==='look')d.look(to);else{p.scene=to;p.play(.25)}
    const stays=to.place===from.place&&KINDS[kind](to);assert.equal(!!d.egg,stays,kind+' '+how+' '+JSON.stringify([from,to]));if(!stays)assert.equal(d.now(n,.5,1),null);stays?kept++:ended++}
  assert.ok(ended>500&&kept>100,ended+' '+kept)});
test('a jump, also over whole bars where every beat falls into place again: one whole bar is heard first',()=>{
  for(const jump of [p=>p.d.stop(),p=>p.jump(),p=>p.stop(300)]){const d=director({random:()=>0});d.log=[];const p=player(d);p.play(4);p.play(.75);jump(p);p.set({});const t=p.t;p.play(1);assert.equal(d.log.length,0,'not with the first one after it');p.play(3);assert.equal(d.log.length,1);assert.ok(d.log[0].t-t>=2-1e-6);assert.equal(d.log[0].cell,0)}});
test('pause: nothing is made up for, the time played is kept',()=>{const d=director({random:()=>0});d.log=[];const p=player(d);p.play(4);p.stop(3600);assert.equal(d.now(3,0,1),null);p.play(1);assert.equal(d.log.length,0,'not on the first beat after an hour of pause');p.play(2);assert.equal(d.log.length,1);p.stop();assert.equal(d.egg,null);p.play(12);assert.equal(d.log.length,1)});
test('another tempo in the middle: it goes on with the new beat; another meter ends it',()=>{
  const mid=()=>{const d=director({random:()=>0});const p=player(d);while(!d.egg)p.play(1);return[d,p]};
  {const [d,p]=mid(),e=d.egg;p.bpm=150;p.play(.25);assert.equal(d.egg,e);p.bpm=90;p.play(.25);assert.equal(d.egg,e);p.play(2);assert.equal(d.egg,null)}
  {const [d,p]=mid();p.set({meter:'3/4'});p.play(.4);assert.equal(d.egg,null)}
  {const [d,p]=mid();p.jump();p.play(.25);assert.equal(d.egg,null)}});
test('another tempo in the middle: still two to six seconds, still ending with a bar or a beat, and moving on without a jump',()=>{
  let bars=0,all=0;for(const [m,[cells,per]] of Object.entries(METER))for(const from of [20,48,60,120,200,300])for(const to of [20,30,60,97,120,240,300])for(const after of [1,2,5,9]){
    const d=director({random:()=>0}),p=player(d);p.set({meter:m});p.bpm=from;while(!d.egg)p.play(m==='free'?.25:1/cells);const e=d.egg,t0=e.t,free=m==='free';
    // watch it box by box, with the tempo changed after so many boxes
    let last=e.p??0,end=null,len=60/from/per,prev=null,n=e.start;for(let i=0;i<400&&end==null;i++){const v=d.egg===e?e:null;if(!v){end=prev;break}
      len=e.len;const t=e.at+(n-e.from)*len;for(let f=0;f<1;f+=.05){const s=d.now(n,f,per);if(!s){end=t+f*len;break}assert.ok(s.p>=last-1e-9&&s.p<=1,'forward only');assert.ok(s.p-last<.05*len/2+.12,'no jump '+(s.p-last));last=s.p}
      prev=t+len;if(i===after-1)p.bpm=to;p.play(free?.25:1/cells);n++}
    const sec=end-t0;all++;assert.ok(sec>=1.9||sec>=after*60/from/per-.01,[m,from,to,after,sec].join());assert.ok(sec<=6.05*1.03,[m,from,to,after,sec].join());if((n-e.start)%cells===0)bars++}
  assert.ok(bars>all/3,bars+' of '+all)});
test('the case from the review: 120 BPM, at once 60',()=>{const d=director({random:()=>0}),p=player(d);while(!d.egg)p.play(.25);const e=d.egg,t=e.t;p.bpm=60;p.play(.25);assert.equal(d.egg,e);const end=e.at+(e.start+e.cells-e.from)*e.len-t;assert.ok(end>=2&&end<=6,end);assert.equal(e.cells%4,0,'with a whole bar')});
test('a tempo set by hand in the middle of a box: the surprise goes on from where it is and still lasts two to six seconds',()=>{
  let all=0;for(const from of [30,60,120,200,300])for(const to of [20,30,60,97,200,300])for(const after of [1,2,3,5])for(const part of [.05,.5,.95])if(from!==to&&after*60/from<5){
    const d=director({random:()=>0}),b=(t,n,bpm)=>d.beat({t,n,cell:n%4,cells:4,len:60/bpm,per:1,bpm,key:'4/4',free:false,scene:SCENE});let t=0,n=0;while(true){b(t,n,from);if(d.egg)break;t+=60/from;n++}
    // the page keeps the part of the box that has sounded and plays the rest of it at the new speed
    const e=d.egg,t0=t;for(let i=1;i<after;i++){t+=60/from;n++;b(t,n,from)}if(n+1>=e.start+e.cells)continue;const gap=part*60/from+(1-part)*60/to,p=d.now(n,Math.min(1,gap/(60/from)),1);
    t+=gap;n++;b(t,n,to);const say=[from,to,after,part].join();all++;assert.equal(d.egg,e,say);assert.ok(Math.abs(d.now(n,0,1).p-p.p)<.01,'no jump '+say);
    const end=t+(e.start+e.cells-n)*60/to-t0;assert.ok(end>=1.99&&end<=6.01,say+' '+end);assert.ok(d.now(n,.99*(e.start+e.cells-n),1).p>.98,'plays to its end');
    if(60/to<=t0+6-t)assert.ok(Number.isInteger(e.cells),'on a beat '+say)}
  assert.ok(all>150,all);
  // another meter, a gap, or a place elsewhere in the bar is still a cut
  for(const [key,gap,skip] of [['3/4',0,0],['4/4',2,0],['4/4',0,1]]){const d=director({random:()=>0});let t=0,n=0;while(true){d.beat({t,n,cell:n%4,cells:4,len:.5,per:1,bpm:120,key:'4/4',free:false,scene:SCENE});if(d.egg)break;t+=.5;n++}d.beat({t:t+.5+gap,n:n+1,cell:(n+1+skip)%4,cells:4,len:1,per:1,bpm:60,key,free:false,scene:SCENE});assert.equal(d.egg,null)}});
test('a whole note as one box at 20 BPM: the surprise ends inside the box, and the next one is due from there',()=>{
  for(const [per,len] of [[.25,12],[.125,24]]){const c=span({cells:4,len,per});assert.ok(c*len>=2&&c*len<=6,len+': '+c*len);assert.ok(Math.abs(c/per-Math.round(c/per))<1e-9,'whole beats');
    const d=director({random:()=>0});d.level='low';d.log=[];let t=0;for(let n=0;n<40;n++){d.beat({t,n,cell:n%4,cells:4,len,per,bpm:20,key:'x',free:false,scene:SCENE});if(d.egg&&d.egg.start===n){assert.ok(d.now(n,.01,per));assert.equal(d.now(n,6.1/len,per),null)}t+=len}
    assert.ok(d.log.length>=2);d.log.slice(1).forEach((e,i)=>{const gap=e.t-d.log[i].t-d.log[i].cells*len;assert.ok(gap>=40-1e-6&&gap<40+4*len+1e-6,'gap '+gap)})}});
test('small steps of live following do not disturb it',()=>{const d=director({random:()=>0});d.log=[];const p=player(d);for(let i=0;i<30;i++){p.bpm=120+(i%2?.8:-.8);p.play(1)}assert.equal(d.log.length,2);for(const e of d.log)assert.equal(e.cell,0)});
test('dropped frames: the bar count survives',()=>{const d=director({random:()=>0});d.log=[];const p=player(d);p.play(64,2);assert.ok(d.log.length>=1);for(const e of d.log)assert.ok(Math.abs(e.t/2-Math.round(e.t/2))<1e-6)});
test('length: two to six seconds of whole bars, at every tempo and in every meter',()=>{
  assert.equal(span({cells:4,len:.5,per:1}),8);assert.equal(span({cells:4,len:1,per:1}),4);assert.equal(span({cells:4,len:3,per:1}),2,'20 BPM: two beats, not twelve seconds');assert.equal(span({cells:12,len:1,per:3}),6);
  for(const [m,[cells,per]] of Object.entries(METER))for(let bpm=20;bpm<=300;bpm++){const len=60/bpm/per,c=span({cells,len,per,free:m==='free'}),s=c*len;assert.ok(s>=1.99&&s<=6.01,m+' '+bpm+' '+s);assert.ok(Number.isInteger(c)&&(m==='free'||c%cells===0||cells*len>6&&c%per===0),m+' '+bpm+' '+c)}
  // a video at half speed, and a beat that is not a whole number of boxes
  assert.equal(span({cells:4,len:6,per:1}),1);assert.equal(span({cells:4,len:12,per:1})*12,4,'a beat of twelve seconds: four seconds of it');assert.ok(span({cells:3,len:1,per:.5})>=1)});
test('seen for a whole second: told once, never for a forced one, not after it was taken back',()=>{
  const go=force=>{const d=director({random:()=>0});const p=player(d);if(force){d.force('greet');p.play(2)}else while(!d.egg)p.play(.25);return[d,p]};
  {const [d]=go();assert.equal(d.seen(.6),null);assert.equal(d.seen(.3),null);assert.equal(d.seen(.2),d.egg.kind);assert.equal(d.seen(5),null,'only once')}
  {const [d]=go(true);assert.ok(d.egg.forced);assert.equal(d.seen(5),null)}
  {const [d]=go();d.seen(.5);d.stop(d.egg.t+.5);assert.equal(d.seen(5),null)}
  assert.equal(director().seen(5),null)});
test('the hints say what the rule does',()=>{
  const {hint,NAMES}=require('../egg-album.js');assert.deepEqual(Object.keys(NAMES).sort(),Object.keys(KINDS).sort());assert.equal(Object.keys(NAMES).length,16);
  for(const [k,lines] of Object.entries(WHERE))for(const w of lines){const h=Object.fromEntries(hint(w).map(([a,b],i)=>[a+(i>2?i:''),b]));assert.ok(h['場景']&&h['天氣']&&h['時段'],k);
    // what each line names is enough: anything else may be as it likes
    for(const place of w.place||['forest','river','town'])for(const weather of w.weather||['clear','fog','storm','snow'])for(const night of w.time?[w.time==='night']:[true,false])assert.ok(KINDS[k]({place,weather,night,pet:w.pet?'cat':'none',items:w.items||'note',sky:!!w.sky}),k)}});
test('only what fits the scene, never the same twice in a row',()=>{
  const at=o=>eligible({...SCENE,sky:true,...o});
  assert.ok(!at({place:'town'}).some(k=>['butterfly','squirrel','leaves','rabbit','ducks','dragonfly','spirit','lantern'].includes(k)));
  assert.ok(!at({}).some(k=>['passer','stray','pigeons','ducks','dragonfly','star','spirit','lantern'].includes(k)));
  assert.ok(!at({place:'river'}).some(k=>['passer','stray','pigeons','squirrel','leaves','spirit'].includes(k)));
  assert.ok(at({night:true}).includes('star')&&!at({night:true,weather:'storm'}).includes('star')&&!at({night:true,sky:false}).includes('star')&&!at({}).includes('star'));
  assert.ok(!at({pet:'none'}).includes('pet')&&!at({items:'note'}).includes('treasure'));
  const seen=new Set();for(const place of ['forest','town','river'])for(const night of [true,false])for(const weather of ['clear','cloudy','rain','storm','snow','fog']){const l=at({place,night,weather});assert.ok(l.length>=3);l.forEach(k=>seen.add(k))}assert.deepEqual([...seen].sort(),Object.keys(KINDS).sort());
  const {log}=run(5,'mid','4/4',120,7200);for(let i=1;i<log.length;i++)assert.notEqual(log[i].kind,log[i-1].kind);assert.ok(new Set(log.map(e=>e.kind)).size>=6)});
test('progress follows the beat',()=>{const d=director({random:()=>0});const p=player(d);while(!d.egg)p.play(.25);const e=d.egg;assert.ok(e);
  assert.equal(d.now(e.start,0,1).p,0);assert.equal(d.now(e.start+1,.5,1).beat,1.5);assert.equal(d.now(e.start+e.cells,0,1),null);assert.equal(d.now(e.start-1,.9,1),null)});
test('eight hours: cheap, and nothing piles up',()=>{const t=process.hrtime.bigint(),{log}=run(9,'mid','4/4',200,28800),ms=Number(process.hrtime.bigint()-t)/1e6;assert.ok(ms<1500,ms+' ms for 96000 beats');assert.ok(log.length>300)});
