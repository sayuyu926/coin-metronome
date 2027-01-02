// Node.js + @napi-rs/canvas. Offline canvas compositing and timing probes only.
// Run: node playback.cjs path/to/sheets [--json]
// No browser, audio device or external requests. Does not change the sheets.
'use strict';
const {createCanvas,loadImage}=require('@napi-rs/canvas'),path=require('node:path'),assert=require('node:assert/strict');
const args=process.argv.slice(2);
const folder=path.resolve(args.find(a=>a!=='--json')||path.join(__dirname,'../sheets'));
const pets=['cat','dog'],modes=['walk','brisk','run','sprint','sit','sleep'];
const order=['tail','hind','fore','body','head','ears'];
const W=128,H=96,scales=[1,1.5,2],bpms=[20,70,120,190,300],rates=[30,60];
const report={engine:'@napi-rs/canvas '+require('@napi-rs/canvas/package.json').version,units:'sprite pixels',scales,bpms,rates,order,conditions:'Nearest neighbour, integer origin, single shared frame index. Simulation only.',perScale:[],timelines:[],failures:[],summary:{}};
async function load(p,m){
 const sprites={};
 for(let n of [...order,'full']){
  const img=await loadImage(path.join(folder,p,m,n+'.png'));
  assert.equal(img.width,W*16);assert.equal(img.height,H*2);sprites[n]=img;
 }
 return sprites;
}
function stage(s){
 const canvas=createCanvas(W*s,H*s),ctx=canvas.getContext('2d');
 ctx.imageSmoothingEnabled=false;
 return {canvas,ctx,w:canvas.width,h:canvas.height};
}
function draw(stage,sprites,f,layers){
 const {ctx,w,h}=stage;
 ctx.clearRect(0,0,w,h);
 const sx=(f%16)*W,sy=(f>>4)*H;
 for(let n of layers)ctx.drawImage(sprites[n],sx,sy,W,H,0,0,w,h);
}
function diffs(a,b){
 const x=a.canvas.data(),y=b.canvas.data();
 if(x.equals(y))return 0;
 let d=0;
 for(let i=0;i<x.length;i+=4)if(x.readUInt32LE(i)!==y.readUInt32LE(i))d++;
 return d;
}
function key(p,m,f){return p+'/'+m+'/'+f}
async function main(){
 const banks={},frames=new Map();
 for(let p of pets)for(let m of modes)banks[p+'/'+m]=await load(p,m);
 for(let s of scales){
  const a=stage(s),b=stage(s),stats={scale:s,frames:0,comparisons:0,differingPixels:0,differingFrames:0,partialAlpha:0};
  for(let p of pets)for(let m of modes)for(let f=0;f<32;f++){
   const idx=key(p,m,f),sprites=banks[p+'/'+m];
   draw(a,sprites,f,order);draw(b,sprites,f,['full']);
   const d=diffs(a,b);stats.frames++;stats.comparisons+=a.w*a.h;stats.differingPixels+=d;
   if(d){stats.differingFrames++;if(report.failures.length<20)report.failures.push({idx,scale:s,pixels:d})}
   const buf=a.canvas.data();for(let i=3;i<buf.length;i+=4)if(buf[i]&&buf[i]!==255)stats.partialAlpha++;
   if(!frames.has(idx))frames.set(idx,0);frames.set(idx,frames.get(idx)+Number(!d));
  }
  report.perScale.push(stats);
 }
 // One integer ratio per sample. BPM labels are test tempos, not gait thresholds.
 // At 190 BPM / 30 Hz not every beat lies inside a displayed contact frame.
 // Count that case before pinning the first display sample at or after each beat.
 // Sixteenth-of-a-beat indices need not occur on every display at high tempos.
 const canvasA=stage(1),canvasB=stage(1);
 const schedule=['walk','brisk','run','sprint','run','brisk','walk'];
 const contacts=beat=>2+16*(beat%2);
 for(let bpm of bpms)for(let fps of rates){
  const r={bpm,fps,drawTicks:0,petFrames:0,beats:0,phaseOnlyMisses:0,firstDisplayMisses:0,maxFirstDisplayDelayMs:0,seamCrossings:0,consecutive31to00:0,midBeatGaitChanges:0,frameMismatches:0};
  const denom=fps*60;
  let prevBeat=-1,prevMode,prevRaw=-1;
  // Hold each gait for two beats and switch halfway through a beat.
  for(let tick=0;tick*bpm<(schedule.length*2+1)*denom;tick++){
   const num=tick*bpm,beat=Math.floor(num/denom),ticks16=Math.floor(num*16/denom);
   const raw=(2+ticks16)%32;
   const m=schedule[Math.min(schedule.length-1,Math.floor((ticks16+8)/32))];
   const onset=beat!==prevBeat, f=onset?contacts(beat):raw;
   if(onset){
    r.beats++;
    r.phaseOnlyMisses+=Number(raw!==contacts(beat));
    r.firstDisplayMisses+=Number(f!==contacts(beat));
    r.maxFirstDisplayDelayMs=Math.max(r.maxFirstDisplayDelayMs,1000*(num-beat*denom)/(denom*bpm/60));
    assert.equal(beat,prevBeat+1);
   }
   if(prevMode&&m!==prevMode){r.midBeatGaitChanges++;assert.equal(f,raw)}
   if(raw<prevRaw){r.seamCrossings++;if(prevRaw===31&&raw===0)r.consecutive31to00++}
   for(let p of pets){
    // Re-render every tick at native size. Above, every admissible index was
    // also compared at 1.5x and 2x individually, including skipped indices.
    const sprites=banks[p+'/'+m];
    draw(canvasA,sprites,f,order);draw(canvasB,sprites,f,['full']);
    const mismatch=diffs(canvasA,canvasB)>0||frames.get(key(p,m,f))!==scales.length;
    r.frameMismatches+=Number(mismatch);r.petFrames++;
   }
   prevBeat=beat;prevMode=m;prevRaw=raw;r.drawTicks++;
  }
  r.maxFirstDisplayDelayMs=Number(r.maxFirstDisplayDelayMs.toFixed(3));
  assert.equal(r.beats,schedule.length*2+1);assert.equal(r.midBeatGaitChanges,schedule.length-1);
  assert.equal(r.seamCrossings,schedule.length);assert.equal(r.firstDisplayMisses,0);
  report.timelines.push(r)
 }
 const sum=(a,k)=>a.reduce((acc,r)=>acc+r[k],0);
 for(let k of ['drawTicks','beats','petFrames','phaseOnlyMisses','firstDisplayMisses','seamCrossings','consecutive31to00','midBeatGaitChanges','frameMismatches'])report.summary[k]=sum(report.timelines,k);
 for(let k of ['frames','differingPixels','comparisons','partialAlpha'])report.summary[k]=sum(report.perScale,k);
 const s=report.summary;
 report.ok=s.differingPixels===0&&s.partialAlpha===0&&s.frameMismatches===0&&s.firstDisplayMisses===0;
 if(args.includes('--json'))console.log(JSON.stringify(report,null,2));
 else {console.table(report.perScale);console.table(report.timelines);console.log(s);console.log(report.ok?'PASS':'FAIL',report.failures)}
 if(!report.ok)process.exitCode=1
}
main().catch(e=>{console.error(e);process.exitCode=1});
