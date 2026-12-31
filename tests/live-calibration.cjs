/* How often is a live 8-12 s window right about the meter, by confidence?  node tests/live-calibration.cjs [count] [from] */
'use strict';
const {random}=require('./rhythm-synth.cjs'),{estimate}=require('../analysis-v2.js'),n=+process.argv[2]||150,from=+process.argv[3]||0;
const one=new Map(),pair=new Map(),add=(m,c,ok)=>{const k=Math.min(.9,Math.floor(c*10)/10).toFixed(1),v=m.get(k)||[0,0];v[1]++;v[0]+=ok;m.set(k,v)};
for(let s=from;s<from+n;s++){const c=random(s);for(const t of c.truth){let last=null;for(let to=t.start+8.5;to<Math.min(t.end,t.start+15);to+=3){const a=Math.max(t.start,to-12),q=estimate(c.samples.slice(Math.floor(a*c.sr),Math.floor(to*c.sr)),c.sr),ok=q.meter===t.meter;add(one,q.meterConfidence,ok);if(last&&last.meter===q.meter)add(pair,Math.min(last.meterConfidence,q.meterConfidence),ok);last=q}}}
const show=m=>[...m].sort().map(([k,[a,b]])=>`${k}+: ${a}/${b} (${Math.round(a/b*100)}%)`).join('\n  ');
console.log('single window\n  '+show(one)+'\ntwo windows in a row agree (lower confidence)\n  '+show(pair));
