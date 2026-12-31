/* Accuracy report for analysis-v2.js.   node tests/rhythm-cases.cjs [--seeds 5] [--random 200 [--from 1000] [--changes|--returns]] [--brief] [--check]
   --check exits 1 when a result falls below the recorded floor. */
'use strict';
const path=require('node:path'),{CASES,make,random,changes,returns}=require('./rhythm-synth.cjs');
const {analyzeTrack,estimate}=require(path.resolve(process.env.ANALYSIS||path.join(__dirname,'../analysis-v2.js')));
const arg=(k,d)=>{const i=process.argv.indexOf(k);return i<0?d:+process.argv[i+1]},seeds=arg('--seeds',1),quietOut=process.argv.includes('--brief');
(async()=>{
  const sum={speed:[0,0],meter:[0,0],down:[0,0],count:[0,0],bound:[],inside:[0,0],misled:[0,0],sure:[0,0],unsure:[0,0],falseSure:[0,0],live:[0,0],liveSure:[0,0]};
  const R=arg('--random',0),from=arg('--from',1000),jobs=R?Array.from({length:R},(_,i)=>['隨機 '+(from+i),from+i]):Object.keys(CASES).flatMap(n=>Array.from({length:seeds},(_,s)=>[n,s]));
  for(const [title,s] of jobs){
    const c=R?(process.argv.includes('--changes')?changes:process.argv.includes('--returns')?returns:random)(s):make(title,s?926+s*77:0),name=c.label||title,t0=performance.now(),r=await analyzeTrack(c.samples,c.sr),ms=performance.now()-t0,marks=[];
    // very fast music alone cannot tell 208 from 104: either is fine, but it must not sound sure of a wrong meter
    if(c.octave){const x=r.sections[0],ok=[1,.5].some(k=>Math.abs(x.bpm/c.truth[0].bpm/k-1)<.02)&&(x.meter===c.truth[0].meter||x.meterConfidence<.38);marks.push(ok?'ok  (計拍層級不定)':'BAD');sum.octave=sum.octave||[0,0];sum.octave[1]++;sum.octave[0]+=ok}
    else if(!c.known){const top=Math.max(0,...r.sections.map(x=>x.meterConfidence));sum.falseSure[1]++;if(top>=.38)sum.falseSure[0]++;marks.push(top<.38?'ok  (拍號信心低)':'BAD (無依據卻有信心)')}
    else for(const t of c.truth){
      const mid=(t.start+t.end)/2,x=r.sections.find(q=>mid>=q.start&&mid<q.end)||r.sections[0];
      if(!c.gradual){const ok=Math.abs(x.bpm/t.bpm-1)<.02;sum.speed[1]++;sum.speed[0]+=ok;marks.push(ok?'速度ok':'速度BAD')}
      const m=x.meter===t.meter;sum.meter[1]++;sum.meter[0]+=m;marks.push(m?'拍號ok':'拍號BAD');
      const b=x.meterConfidence>=.55?sum.sure:sum.unsure;b[1]++;b[0]+=m;
      if(m&&!c.gradual){const bar=60/t.bpm*t.beatsPerBar,e=((x.anchor-t.start)%bar+bar*1.5)%bar-bar/2,ok=Math.abs(e)<.08;sum.down[1]++;sum.down[0]+=ok;if(!ok)marks.push('第一拍BAD')}
      if(!c.gradual)for(const at of [t.start+12.5])if(at<t.end){const a=Math.floor((at-12)*c.sr),q=estimate(c.samples.slice(a,a+12*c.sr),c.sr),g=q.meter===t.meter;sum.live[1]++;sum.live[0]+=g;if(q.meterConfidence>=.58){sum.liveSure[1]++;sum.liveSure[0]+=g}}
    }
    if(c.known&&!c.gradual&&!c.octave){const ok=r.sections.length===c.truth.length;sum.count[1]++;sum.count[0]+=ok;if(!ok)marks.push('段數BAD');for(const t of c.truth.slice(1)){const e=Math.min(...r.sections.slice(1).map(q=>Math.abs(q.start-t.start)),99);sum.bound.push(e)}
      // every second of the piece except the bar next to a change, not only the middle of each part:
      // wrong speed without a hint, or a wrong meter, that the page would show as certain
      const bad=[];let any=false;for(const t of c.truth)for(let at=t.start+Math.max(2,72/t.bpm*t.beatsPerBar);at<t.end-Math.max(2,72/t.bpm*t.beatsPerBar);at++){const q=r.sections.find(x=>at>=x.start&&at<x.end)||r.sections.at(-1),same=b=>Math.abs(b/t.bpm-1)<.02,right=same(q.bpm)&&q.meter===t.meter;
        const lost=!same(q.bpm)&&!(q.alt&&same(q.alt))&&q.confidence>=.55||q.meter!==t.meter&&q.meterConfidence>=.55&&!q.guess;sum.inside[1]++;sum.inside[0]+=right;if(lost){any=true;bad.push(Math.round(at))}}
      sum.misled[1]+=1;sum.misled[0]+=any;if(any)marks.push(`段內BAD ${bad[0]}–${bad.at(-1)}s 共${bad.length}秒`)}
    if(!quietOut&&(!s||marks.some(m=>/BAD/.test(m))))console.log((s?'#'+s+' ':'')+name.padEnd(36),marks.join(' '),`${Math.round(ms)}ms`,'\n     ',r.sections.map(q=>`${q.start.toFixed(2)}s ${q.bpm} ${q.meter} (${q.confidence}/${q.meterConfidence})`).join(' | '));
  }
  const f=([a,b])=>`${a}/${b}`,bs=sum.bound.sort((a,b)=>a-b);
  const out={速度:f(sum.speed),拍號:f(sum.meter),第一拍:f(sum.down),段落數:f(sum.count),逐秒速度與拍號都對:f(sum.inside),有把握卻錯的曲子:f(sum.misled),'高信心(>=.55)拍號正確':f(sum.sure),'其餘拍號正確':f(sum.unsure),'無依據卻有信心':f(sum.falseSure),'12秒跟拍視窗拍號':f(sum.live),'跟拍高信心(>=.58)正確':f(sum.liveSure),邊界誤差中位:bs[bs.length>>1]?.toFixed(3),邊界誤差最大:bs.at(-1)?.toFixed(3)};
  console.log(JSON.stringify(out,null,1));
  if(process.argv.includes('--check')){const p=([a,b])=>b?a/b:1,bad=[];
    if(p(sum.speed)<.97)bad.push('speed');if(p(sum.meter)<.9)bad.push('meter');if(p(sum.sure)<.97)bad.push('confident but wrong');if(sum.octave&&sum.octave[0]<sum.octave[1])bad.push('fast tempo');if(sum.falseSure[0])bad.push('confident without evidence');if(p(sum.count)<.98)bad.push('sections');if(sum.misled[0]>sum.misled[1]*.01)bad.push('sure but wrong inside a section');if(bs[bs.length>>1]>.1)bad.push('boundary');
    if(bad.length){console.error('FAILED: '+bad.join(', '));process.exitCode=1}else console.log('PASS')}
})().catch(e=>{console.error(e);process.exitCode=1});
