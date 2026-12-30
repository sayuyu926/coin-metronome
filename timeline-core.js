/* RhythmTimeline: deterministic beat grid over edited sections and inferred beat positions.
   Times are media seconds. No audio data, network or browser state. */
(function(root){
"use strict";
const U={w:1,h:.5,q:.25,dq:.375,e:.125,s:.0625,t:.03125,dh:.75,de:.1875};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),mod=(x,n)=>((x%n)+n)%n;
const meterParts=m=>m==='free'?[1,4]:/^([1-9]|1[0-6])\/(2|4|8|16|32)$/.test(m||'')?m.split('/').map(Number):null;
const unitFor=m=>{const [n,d]=meterParts(m)||[4,4];return d===2?'h':d===4?'q':d===8?([6,9,12].includes(n)?'dq':'e'):d===16?'s':'t'};
const num=(x,d)=>Number.isFinite(Number(x))&&x!==null&&x!==''?Number(x):d;
const uniqTimes=(arr,min=-Infinity,max=Infinity)=>[...new Set((Array.isArray(arr)?arr:[]).map(Number).filter(v=>Number.isFinite(v)&&v>=min&&v<=max))].sort((a,b)=>a-b);
function normalize(map,fallback={}){
 const duration=Math.max(0,num(map?.duration,num(fallback.duration,0)));
 const b=clamp(num(map?.bpm,num(fallback.bpm,92)),20,300),m=meterParts(map?.meter)?map.meter:meterParts(fallback.meter)?fallback.meter:'4/4',u=U[map?.unit]?map.unit:unitFor(m);
 let ss=(Array.isArray(map?.sections)?map.sections:[]).map((s,i)=>({...s,start:clamp(num(s.start,i?Infinity:0),0,duration||Infinity)})).filter(s=>Number.isFinite(s.start)&&(duration===0||s.start<duration)).sort((a,b)=>a.start-b.start);
 ss=ss.filter((s,i)=>i===0||s.start-ss[i-1].start>.005);
 if(!ss.length)ss=[{start:0,bpm:b,meter:m,unit:u,confidence:0,anchor:0,manual:true}];
 if(ss[0].start>0)ss.unshift({...ss[0],start:0,anchor:num(ss[0].anchor,0),confidence:Math.min(.25,num(ss[0].confidence,0))});
 const beats=uniqTimes(map?.beats,0,duration||Infinity);
 const sections=ss.map((s,i)=>{
  const meter=meterParts(s.meter)?s.meter:m, unit=meter==='free'?'q':U[s.unit]?s.unit:unitFor(meter), end=ss[i+1]?.start??(duration||num(s.end,s.start+60)),anchor=num(s.anchor,s.start),bpm=clamp(num(s.bpm,b),20,300);
  return {...s,start:s.start,end:Math.max(s.start+.001,end),meter,unit,bpm,anchor,confidence:clamp(num(s.confidence,0),0,1),meterConfidence:clamp(num(s.meterConfidence,num(s.confidence,0)),0,1),beats:uniqTimes(s.beats,Math.max(0,s.start-3),end+3),manual:!!s.manual};
 });
 return {...map,duration,bpm:b,meter:m,unit:u,beats,sections};
}
function lowerBound(a,x,get=v=>v){let lo=0,hi=a.length;while(lo<hi){let mid=(lo+hi)>>1;if(get(a[mid])<x)lo=mid+1;else hi=mid}return lo}
function interpolation(times,period,anchor){
 if(times.length<2)return {toCoord:t=>(t-anchor)/period,toTime:x=>anchor+x*period,base:0};
 const n=times.length-1,valid=d=>d>=.1&&d<=3.5,head=valid(times[1]-times[0])?times[1]-times[0]:period,tail=valid(times[n]-times[n-1])?times[n]-times[n-1]:period;
 function toCoord(t){if(t<=times[0])return (t-times[0])/head;if(t>=times[n])return n+(t-times[n])/tail;const i=lowerBound(times,t);return i-1+(t-times[i-1])/(times[i]-times[i-1])}
 function toTime(x){if(x<=0)return times[0]+x*head;if(x>=n)return times[n]+(x-n)*tail;const i=Math.floor(x);return times[i]+(x-i)*(times[i+1]-times[i])}
 const near=toCoord(anchor),base=Math.abs(toTime(Math.round(near))-anchor)<Math.min(.18,period*.35)?Math.round(near):near;
 return {toCoord,toTime,base}
}
function compile(input,{mode='sections',settings={},sub=1,nudge=0,duration=0}={}){
 const map=normalize(input,{...settings,duration}),div=Math.max(1,num(sub,1)|0),actualDuration=duration||map.duration||map.sections.at(-1).end;
 let sections=map.sections;
 if(mode==='fixed'){const first=sections[0],meter=meterParts(settings.meter)?settings.meter:first.meter,unit=meter==='free'?'q':U[settings.unit]?settings.unit:first.unit;sections=[{start:0,end:actualDuration,bpm:clamp(num(settings.bpm,map.bpm),20,300),meter,unit,anchor:num(settings.anchor,first.anchor),confidence:first.confidence,manual:true}]}
 const grids=sections.map((s,idx)=>{
  const [n,d]=meterParts(s.meter)||[4,4],cells=s.meter==='free'?1:U[s.unit]*d,period=60/s.bpm,steps=cells*div;
  const useBeats=mode==='smart'&&!s.manual;
  let beats=useBeats&&s.beats?.length>=2?s.beats:useBeats?map.beats.filter(t=>t>=s.start-.6&&t<=s.end+.6):[];
  if(beats.length&&beats.some((t,i)=>i>0&&(t-beats[i-1]<.1||t-beats[i-1]>3.5)))beats=[];
  const i=interpolation(beats,period,s.anchor);
  return {...s,n,d,cells,steps,div,idx,i,period,beats:s.beats||[]};
 });
 function at(t){let j=lowerBound(grids,t+1e-7,g=>g.start)-1;return grids[clamp(j,0,grids.length-1)]}
 function events(from,to,fn){
  let count=0,begin=Math.max(0,from-nudge),finish=Math.min(actualDuration+1e-7,to-nudge);
  if(finish<=begin)return 0;
  let j=Math.max(0,lowerBound(grids,begin+1e-7,g=>g.start)-1);
  for(;j<grids.length;j++){
   let g=grids[j];if(g.start>=finish)break;
   if(g.steps*g.bpm/60>80||g.end<=begin)continue;
   const l=Math.max(g.start,begin),r=Math.min(g.end,finish),{toCoord,toTime,base}=g.i;
   const f0=Math.ceil((toCoord(l)-base)*g.steps-1e-7);
   for(let f=f0,z=0;z<100000;f++,z++){
    const co=base+f/g.steps,t=toTime(co);
    if(t>=r-1e-8)break;if(t<l-1e-7)continue;
    const local=60/Math.max(.001,toTime(co+1)-toTime(co)),bpm=clamp(local,20,300);
    const position=mod(Math.floor(f/g.div),g.n),subIndex=mod(f,g.div);
    const e={time:t+nudge,cell:position,sub:subIndex,len:Math.max(.003,toTime(co+g.div/g.steps)-t),bpm:Math.round(bpm*10)/10,meter:g.meter,unit:g.unit,segment:g.idx};
    if(!Number.isFinite(e.time)||e.time<from-1e-6||e.time>=to-1e-8)continue;
    fn(e,g);count++;
   }
  }
  return count
 }
 return {map,grids,events,at,duration:actualDuration}
}
root.RhythmTimeline={normalize,compile,meterParts,unitFor};
})(typeof globalThis!=='undefined'?globalThis:this);
