/**
 * Independent pixel QA for the coin metronome companion sprite sheets.
 * Node + sharp, read-only. Run from any cwd:
 *   node checks/qa.cjs [--json] [--order=tail,hind,fore,body,head,ears] [sheets]
 *   node checks/qa.cjs --selftest
 * Exit 1 = failure, 0 = passed with any manual-review flags listed.
 * Pixel positions are zero-based. Positive Y points down on the canvas.
 */
'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const W=128,H=96,COLS=16,COUNT=32,SW=W*COLS,SH=H*2,GROUND=93;
const args=process.argv.slice(2);
const ORDER=['tail','hind','fore','body','head','ears'];
const order=(args.find(x=>x.startsWith('--order='))?.slice(8).split(',')||ORDER);
assert.deepEqual(order.slice().sort(),ORDER.slice().sort(),'--order must contain the six layers once each');
const src=path.resolve(args.find(x=>!x.startsWith('--'))||path.join(__dirname,'../sheets'));
const actions=['walk','brisk','run','sprint','sit','sleep'];
const extrema=[2,10,18,26], fno=f=>'F'+String(f).padStart(2,'0');
const fmt=n=>Number.isFinite(n)?Number(n.toFixed(3)):null;
const median=arr=>{const a=arr.slice().sort((l,r)=>l-r);return a.length?(a[a.length>>1]+a[(a.length-1)>>1])/2:NaN};
const avg=arr=>arr.reduce((a,v)=>a+v,0)/arr.length;
async function read(file){
  const s=sharp(file,{limitInputPixels:SW*SH});
  const m=await s.metadata();
  assert.equal(m.format,'png',file+' must be PNG');
  assert(m.hasAlpha,file+' must contain transparency');
  assert(!m.pages||m.pages===1,file+' animated input not supported');
  const {data,info}=await s.toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true});
  assert.deepEqual([info.width,info.height,info.channels],[SW,SH,4],file+' unexpected raster');
  return data;
}
function extract(sheet,k){
  const out=Buffer.alloc(W*H*4),x0=k%COLS*W,y0=(k>>4)*H;
  for(let y=0;y<H;y++){
    const start=((y0+y)*SW+x0)*4;
    sheet.copy(out,y*W*4,start,start+W*4);
  }
  return out;
}
function stat(b){
  let n=0,sx=0,sy=0,l=W,r=-1,t=H,d=-1,partial=0,border=0;
  let run=0,flat=0;
  const skyline=new Int16Array(W).fill(-1);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const a=b[(x+y*W)*4+3];
    if(a!==0&&a!==255)partial++;
    if(y===GROUND){run=a===255?run+1:0;flat=Math.max(run,flat)}
    if(!a)continue;
    n++;sx+=x;sy+=y;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);d=Math.max(d,y);
    if(x===0||y===0||x===W-1||y===H-1)border++;
    if(skyline[x]===-1)skyline[x]=y;
  }
  if(!n)return {n,partial,border,flat,bottom:-1,back:null,center:null};
  const middle=[]; // Middle 22% of the torso width suppresses neck, haunch and long hair.
  for(let x=Math.round(l+.39*(r-l));x<=Math.round(l+.61*(r-l));x++){
    if(skyline[x]>=0)middle.push(skyline[x]);
  }
  return {n,partial,border,flat,bottom:d,center:fmt(sy/n),cx:fmt(sx/n),back:fmt(median(middle)),bounds:[l,t,r,d],edge:Math.min(l,t,W-1-r,H-1-d)};
}
function components(b){
  const a=new Uint8Array(W*H),q=new Int32Array(W*H),result=[];
  for(let p=0;p<a.length;p++)a[p]=b[4*p+3]>0?1:0;
  for(let p=0;p<a.length;p++){
    if(!a[p])continue;
    let len=1,idx=0;a[p]=0;q[0]=p;
    while(idx<len){
      const j=q[idx++],x=j%W,y=Math.floor(j/W);
      for(let iy=Math.max(0,y-1);iy<=Math.min(H-1,y+1);iy++){
        for(let ix=Math.max(0,x-1);ix<=Math.min(W-1,x+1);ix++){
          const v=iy*W+ix;if(a[v]){q[len++]=v;a[v]=0;}
        }
      }
    }
    result.push({pixels:len,x:p%W,y:Math.floor(p/W)});
  }
  return result.sort((a,b)=>b.pixels-a.pixels);
}
function stack(layers){
  const dst=Buffer.alloc(W*H*4);
  // For binary-alpha sheets, the last opaque pixel is the exact source-over value.
  for(const b of layers)for(let p=0;p<b.length;p+=4)if(b[p+3]){dst[p]=b[p];dst[p+1]=b[p+1];dst[p+2]=b[p+2];dst[p+3]=b[p+3]}
  return dst;
}
function diff(a,b){
  let raw=0,visible=0,shape=0,dist=0;
  for(let i=0;i<a.length;i+=4){
    if(a[i]===b[i]&&a[i+1]===b[i+1]&&a[i+2]===b[i+2]&&a[i+3]===b[i+3])continue;
    raw++;
    if(a[i+3]===0&&b[i+3]===0)continue;
    visible++;
    if(a[i+3]!==b[i+3]){shape++;dist++}
    else dist+=(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/(255*3);
  }
  return {raw,visible,shape,dist:fmt(dist)};
}
function phase(y){
  if(!y.every(Number.isFinite))return {ok:false,y};
  const excursion=[],miss=[],signs=[];
  for(let p=0;p<32;p+=16){
    const half=y.slice(p,p+16),low=Math.max(...half),high=Math.min(...half);
    excursion.push(fmt(low-high));
    miss.push(fmt(low-y[p+2]),fmt(y[p+10]-high));
    signs.push(fmt(y[p+2]-y[p+10]));
  }
  const exact=miss.every(m=>m===0)&&Math.min(...signs)>0;
  const ok=miss.every(m=>m<=.5)&&Math.min(...signs)>=1;
  return {ok,exact,targets:extrema.map(k=>y[k]),excursion,miss,y};
}
function continuity(frames){
  const jumps=frames.map((f,k)=>diff(f,frames[(k+1)%COUNT]));
  const data=jumps.map(j=>j.dist),ordered=data.slice(0,31).sort((a,b)=>a-b);
  const med=median(ordered),p95=ordered[Math.floor(.95*(ordered.length-1))],wrap=data[31];
  return {wrap,median:med,p95,maxOther:ordered.at(-1),wrapOverP95:p95?fmt(wrap/p95):null,wrapShape:jumps[31].shape,distances:data,
          review:wrap>Math.max(1.25*p95,1.12*ordered.at(-1),10),
          distinct:new Set(frames.map(b=>crypto.createHash('sha256').update(b).digest('hex'))).size};
}
async function runGroup(root,name,action,reader=read){
  const moving=!['sit','sleep'].includes(action),layers=[...order,'full'];
  const group={id:name+'/'+action,files:0,frames:0,overlapDifferences:0,rawDifferences:0,partialAlpha:0,borderPixels:0,minEdge:Math.min(W,H),disconnectedFrames:0,flatContact:[],errors:[],review:[]};
  const s={};
  for(const l of layers){s[l]=await reader(path.join(root,name,action,l+'.png'));group.files++}
  const frames=Object.fromEntries(layers.map(l=>[l,[]])),center=[],back=[];
  for(let k=0;k<COUNT;k++){
    const cell={};group.frames++;
    for(const l of layers){
      const b=extract(s[l],k);frames[l].push(b);
      const st=cell[l]=stat(b);
      group.partialAlpha+=st.partial;group.borderPixels+=st.border;
      if(!st.n)group.errors.push(fno(k)+' '+l+' empty');
      if(st.partial)group.errors.push(fno(k)+' '+l+' partial alpha '+st.partial);
      if(st.border)group.errors.push(fno(k)+' '+l+' touches frame border '+st.border);
      if(st.n)group.minEdge=Math.min(group.minEdge,st.edge);
    }
    const c=components(frames.full[k]);
    if(c.length>1){group.disconnectedFrames++;group.errors.push(fno(k)+' disconnected '+JSON.stringify(c.slice(1,5)))}
    const compare=diff(stack(order.map(l=>frames[l][k])),frames.full[k]);
    group.overlapDifferences+=compare.visible;group.rawDifferences+=compare.raw;
    if(compare.raw)group.errors.push(fno(k)+' composite differs at '+compare.raw+' RGBA pixels ('+compare.visible+' visible)');
    if(cell.full.bottom>GROUND)group.errors.push(fno(k)+' below y='+GROUND);
    if(!moving&&cell.full.bottom!==GROUND)group.review.push(fno(k)+' idle bottom '+cell.full.bottom);
    if(moving&&(k===2||k===18)){
      const st=cell.fore;
      group.flatContact.push({frame:k,bottom:st.bottom,contiguousPixels:st.flat});
      if(st.flat<4||st.bottom!==GROUND)group.errors.push(fno(k)+' forefoot contact y='+st.bottom+' width='+st.flat);
    }
    center.push(cell.body.center);back.push(cell.body.back);
  }
  if(moving){
    group.centroid=phase(center);group.midBack=phase(back);
    if(!group.centroid.ok&&!group.midBack.ok)group.errors.push('body beat timing outside ±0.5 px or excursion <1 px');
    else if(!group.centroid.exact&&!group.midBack.exact)group.review.push('within ±0.5 px, neither metric exact');
    else if(!group.centroid.ok||!group.midBack.ok)group.review.push('one body timing metric deviates; inspect deformation');
  }
  group.transition={};
  for(const l of layers)group.transition[l]=continuity(frames[l]);
  if(group.transition.full.distinct<2)group.errors.push('static sheet');
  if(group.transition.full.review)group.review.push('large F31→F00 delta');
  if(!moving)for(const l of ['body','head','ears','tail'])if(group.transition[l].distinct<2)group.review.push('static idle '+l+' layer');
  return group;
}
function selfTest(){
  const dot=(b,x,y,a=255,r=50)=>{const pos=(x+W*y)*4;b[pos]=r;b[pos+3]=a};
  const frame=Buffer.alloc(W*H*4);for(let x=6;x<16;x++)dot(frame,x,GROUND);
  const top=Buffer.alloc(frame.length);dot(top,8,GROUND,255,90);
  const stacked=stack([frame,top]);assert.equal(stacked[(8+GROUND*W)*4],90);assert.equal(diff(stacked,frame).raw,1);
  assert.equal(stat(frame).flat,10);assert.equal(components(frame).length,1);
  dot(frame,17,GROUND-1);assert.equal(components(frame).length,2);dot(frame,16,GROUND-1);assert.equal(components(frame).length,1);
  dot(frame,0,9,127);assert.equal(stat(frame).partial,1);assert.equal(stat(frame).border,1);
  const sheet=Buffer.alloc(SW*SH*4);frame.copy(sheet,((H+1)*SW+15*W)*4,0,W*4);
  const tex=Buffer.alloc(W*H*4);dot(tex,9,5);for(let y=0;y<H;y++)tex.copy(sheet,((y+H)*SW+15*W)*4,y*W*4,(y+1)*W*4);
  assert(extract(sheet,31).equals(tex));assert(!extract(sheet,30).equals(tex));
  const ys=Array.from({length:32},(_,k)=>60+2*Math.cos((k-2)*Math.PI/8));assert(phase(ys).exact);assert(!phase(ys.map(y=>120-y)).ok);
  const jumps=continuity(Array.from({length:32},(_,k)=>k===31?tex:frame));assert.equal(jumps.distinct,2);
  console.log('Self-test passed: crop, RGB/alpha, layer order, isolated pixels, floor width, timing, loop delta.');
}
async function main(){
  if(args.includes('--selftest'))return selfTest();
  const report={order,width:W,height:H,ground:GROUND,files:0,frames:0,compared:0,partialAlpha:0,borderPixels:0,disconnectedFrames:0,rawDifferences:0,errors:0,review:0,groups:[]};
  for(const animal of ['cat','dog'])for(const action of actions){
    let g;
    try{g=await runGroup(src,animal,action)}
    catch(e){g={id:animal+'/'+action,errors:[e.message],review:[]}}
    report.groups.push(g);
    for(const key of ['files','frames','partialAlpha','borderPixels','disconnectedFrames','rawDifferences'])report[key]+=g[key]||0;
    report.errors+=g.errors.length;report.review+=g.review.length;
    if(!args.includes('--json')){
      const c=g.transition?.full;
      console.log(g.id,g.errors.length?'FAIL':'PASS',c?'unique='+c.distinct+' wrap='+c.wrap+' p95='+c.p95+' edge='+g.minEdge+' fore='+g.flatContact.map(s=>s.contiguousPixels).join('/'):'',g.centroid?'centroid='+g.centroid.targets+' back='+g.midBack.targets:'');
      for(const err of g.errors.slice(0,5))console.log('  ERROR '+err);
      for(const warn of g.review.slice(0,3))console.log('  REVIEW '+warn);
    }
  }
  report.compared=report.frames*W*H;
  if(args.includes('--json'))console.log(JSON.stringify(report,null,2));else{const {groups,...totals}=report;console.log(JSON.stringify(totals))}
  if(report.errors)process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={stat,diff,phase,stack,extract,components,continuity,runGroup};
