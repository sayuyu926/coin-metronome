/* LiveMap: what smart-follow has actually heard, as timeline sections. Pure logic, no audio.
   live    heard while following
   unheard filler between heard parts: keeps the click going, claims nothing (confidence 0)
   Anything else (hand-edited, imported, analysed from a file) is never overwritten. */
(function(root){
'use strict';
const EPS=.05,r3=x=>Math.round(x*1000)/1000;
const locked=s=>!s.live&&!s.unheard||!!s.manual;
const near=(a,b)=>Math.abs(a.bpm-b.bpm)<=Math.max(3,a.bpm*.035)&&a.meter===b.meter&&a.unit===b.unit;
const barOf=s=>{const U={w:1,h:.5,q:.25,dq:.375,e:.125,s:.0625,t:.03125,dh:.75,de:.1875},[n,d]=String(s.meter==='free'?'1/4':s.meter).split('/').map(Number);return 60/s.bpm*(n/d/(U[s.unit]||.25))};
/* spans heard so far, merged */
function addSpan(spans,a,b){
  const out=[];for(const [x,y] of [...(spans||[]),[a,b]].filter(s=>s[1]>s[0]).sort((p,q)=>p[0]-q[0])){const l=out.at(-1);if(l&&x<=l[1]+.25)l[1]=Math.max(l[1],y);else out.push([x,y])}
  return out.map(([x,y])=>[r3(x),r3(y)]);
}
/* fill everything not heard with the nearest earlier heard settings, else the next ones */
function fill(sections,duration){
  const heard=sections.filter(s=>!s.unheard&&s.end-s.start>EPS).sort((a,b)=>a.start-b.start),out=[];let at=0;
  const gap=(from,to,src)=>{if(to-from>EPS)out.push({start:r3(from),end:r3(to),bpm:src.bpm,meter:src.meter,unit:src.unit,anchor:src.anchor,confidence:0,meterConfidence:0,unheard:true})};
  for(const s of heard){gap(at,s.start,out.at(-1)||s);const start=s.start-at<=EPS?at:s.start;out.push({...s,start:r3(start),end:r3(s.end)});at=s.end}
  if(heard.length)gap(at,duration,heard.at(-1));
  if(out.length&&duration-at<=EPS)out.at(-1).end=duration;
  return out;
}
/* Record one estimate. e = {bpm,meter,unit,anchor,confidence,meterConfidence,from,to} in media seconds,
   from/to = the stretch of the piece this estimate really listened to.
   run = {from,to} of the current uninterrupted listening; start a new one after a seek, pause or rate change. */
function record(map,e,{duration=0,run=null}={}){
  if(!e||!(e.bpm>0)||!(e.to>e.from))return {map:map||null,run};
  // a stretch nobody listened to (sound dropped out, estimates skipped) ends the run
  if(run&&(e.from>run.to+.5||e.to<run.from))run=null;
  const total=Math.max(duration||0,map?.duration||0,e.to),old=(map?.sections||[]).map(s=>({...s}));
  const now=run?{from:run.from,to:Math.max(run.to,e.to)}:{from:Math.max(0,e.from),to:e.to};
  let from=run?Math.max(run.from,Math.min(run.to,e.to)):now.from;
  const vals={bpm:e.bpm,meter:e.meter,unit:e.unit,anchor:e.anchor,confidence:e.confidence??0,meterConfidence:e.meterConfidence??0,live:true,...(e.guess?{guess:true}:{}),...(e.alt?{alt:e.alt}:{})};
  const sameSpeed=s=>Math.abs(s.bpm-vals.bpm)<=Math.max(3,vals.bpm*.035);
  // the meter is still a guess here: a meter confirmed earlier for this passage is better
  if(e.guess){const known=old.find(s=>s.live&&!s.guess&&s.start<e.to&&s.end>from+EPS&&sameSpeed(s));if(known){Object.assign(vals,{meter:known.meter,unit:known.unit,anchor:known.anchor,meterConfidence:known.meterConfidence});delete vals.guess}}
  const prev=run&&old.find(s=>s.live&&!s.manual&&s.start<=run.to-EPS&&s.end>=run.to-EPS);
  // once the meter is confirmed, correct the guessed label of this same stretch
  if(prev&&prev.guess&&!vals.guess&&sameSpeed(prev)){prev.meter=vals.meter;prev.unit=vals.unit;prev.anchor=vals.anchor;prev.meterConfidence=0;delete prev.guess}
  if(prev){
    if(near(prev,vals)){ // same tempo: keep one section, let the speed settle
      vals.bpm=Math.round((prev.bpm*.68+vals.bpm*.32)*10)/10;from=Math.max(run.from,prev.start);
      if(prev.meterConfidence>vals.meterConfidence)vals.anchor=prev.anchor;
    }else{ // a change becomes visible about half a window late; begin on a bar line near there
      const lag=(e.to-e.from)/2,bar=barOf(vals),guess=Math.max(prev.start+.5,run.from,e.to-lag);
      const line=vals.anchor+Math.round((guess-vals.anchor)/bar)*bar;
      from=line>Math.max(prev.start+.4,run.from)&&line<e.to?line:guess;
    }
  }
  const keep=[];
  for(const s of old){
    if(s.unheard)continue;
    if(locked(s)||s.end<=from+EPS||s.start>=e.to-EPS){keep.push(s);continue}
    if(s.start<from-EPS)keep.push({...s,end:from});
    if(s.end>e.to+EPS)keep.push({...s,start:e.to});
  }
  // the new stretch, minus everything the user (or a file) already fixed
  let parts=[[from,e.to]];
  for(const s of keep.filter(locked))parts=parts.flatMap(([a,b])=>s.end<=a||s.start>=b?[[a,b]]:[[a,s.start],[s.end,b]].filter(p=>p[1]-p[0]>EPS));
  for(const [a,b] of parts)keep.push({...vals,start:a,end:b});
  keep.sort((a,b)=>a.start-b.start);
  // join touching live pieces that agree
  const joined=[];for(const s of keep){const l=joined.at(-1);if(l&&l.live&&s.live&&!l.manual&&!s.manual&&s.start-l.end<=.25&&near(l,s)&&!l.guess===!s.guess)l.end=Math.max(l.end,s.end);else joined.push({...s})}
  const sections=fill(joined,total),first=sections[0];
  return {run:now,map:{...(map||{}),duration:total,bpm:first.bpm,meter:first.meter,unit:first.unit,confidence:e.confidence??0,sections,observed:addSpan(map?.observed,now.from,now.to),live:true}};
}
/* Settings to use now. An unsure meter keeps the current meter AND its pulse unit together:
   mixing 6/8's dotted quarter into 4/4 would change what one click means. */
function decide(session,e,current,known){
  const mc=Number(e.meterConfidence)||0,ok=known(e.meter,e.unit);
  // two windows in a row must agree; tests/live-calibration.cjs measures what that is worth
  if(mc>=.35&&ok){session.meterCount=session.candidate===e.meter?(session.meterCount||0)+1:1;session.candidate=e.meter}
  else{session.meterCount=0;session.candidate=null}
  const accept=ok&&(mc>.80||session.meterCount>=2);
  return {meter:accept?e.meter:current.meter,unit:accept?e.unit:current.unit,accepted:accept,downbeat:!!e.anchorIsDownbeat&&(accept||e.meter===current.meter&&e.unit===current.unit)};
}
/* The user corrected the passage that is playing right now: as long as the music goes on
   unchanged, the correction goes on with it. Returns null when there is nothing to extend. */
function extend(map,run,to,duration=0,from=null){
  if(run&&from!=null&&from>run.to+.5)return null; // nobody listened in between
  const i=run?map.sections.findIndex(s=>s.manual&&Math.abs(s.end-run.to)<.3):-1;if(i<0||to<=run.to)return null;
  const next=map.sections.slice(i+1).find(s=>!s.unheard),end=Math.min(to,next?next.start:Infinity);if(end<=map.sections[i].end+EPS)return null;
  const total=Math.max(duration||0,map.duration||0,end),now={from:run.from,to:end};
  return {run:now,map:{...map,duration:total,sections:fill(map.sections.map((s,j)=>j===i?{...s,end}:{...s}),total),observed:addSpan(map.observed,now.from,end)}};
}
const API={record,extend,decide,addSpan,fill};
root.LiveMap=API;if(typeof module!=='undefined'&&module.exports)module.exports=API;
})(typeof globalThis!=='undefined'?globalThis:this);
