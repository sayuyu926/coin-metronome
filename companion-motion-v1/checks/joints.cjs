// Offline, Node + sharp. Rerun with node checks/joints.cjs [sheets folder] [--json].
'use strict';
const {extract,stat}=require('./qa.cjs'),sharp=require('sharp'),path=require('node:path'),assert=require('node:assert/strict');
const args=process.argv.slice(2),root=path.resolve(args.find(a=>a!=='--json')||path.join(__dirname,'../sheets'));
const W=128,N=W*96,D=[-1,1,-128,128];
function cc(mask,empty=false){
 const seen=new Uint8Array(N),groups=[];
 for(let i=0;i<N;i++){
  if(seen[i]||!!mask[i]===empty)continue;
  const q=[i];seen[i]=1;
  for(let j=0;j<q.length;j++)for(let d of D){
   const p=q[j],k=p+d;
   if(k<0||k>=N||seen[k]||Math.abs(k%W-p%W)>1||!!mask[k]===empty)continue;
   seen[k]=1;q.push(k);
  }
  groups.push(q);
 }
 return groups;
}
function shiftedOverlap(part,target,dx,dy){
 let s=0;for(let p of part){
  const x=p%128+dx,y=(p>>7)+dy;
  if(x>=0&&x<128&&y>=0&&y<96&&target[x+y*128])s++;
 }return s;
}
const count=(a)=>a.reduce((m,n)=>m+n,0);
const files=['tail','hind','fore','body','head','ears','full'];
const info={frames:0,framesWithSeparatedParts:0,skullVoids:0,groups:[],jointCount:0,offsetCases:0,zeroOverlaps:0,zeroOverlapOffsets:0,lowest:{},skippedBeats:0,errors:[]};
const mark=(v,m)=>{if(!v)info.errors.push(m)};
(async()=>{
 for(const pet of ['cat','dog'])for(const move of ['walk','brisk','run','sprint','sit','sleep']){
  const id=pet+'/'+move,atlas={},phase=[],r={id,frames:[],maxSeamDistance:{}};info.groups.push(r);
  for(const name of files)atlas[name]=await sharp(path.join(root,id,name+'.png')).ensureAlpha().raw().toBuffer();
  for(let f=0;f<32;f++){
   const M={},P={},label=id+' F'+String(f).padStart(2,'0'),out={frame:f,aligned:[],shiftedMin:[]};
   r.frames.push(out);info.frames++;
   for(const name of files){
    const pix=extract(atlas[name],f),raw=new Uint32Array(pix.buffer,pix.byteOffset,N);
    M[name]=raw;P[name]=cc(raw);
    if(name==='body')phase.push(stat(pix));
    if(name==='fore'&&move!=='sit'&&move!=='sleep'&&(f===2||f===18)){
     const st=stat(pix);
     if(st.flat<11||st.bottom!==93)info.skippedBeats++;
    }
    mark(P[name].length===(name==='ears'?2:1),label+' '+name+' component count '+P[name].length);
   }
   if(P.full.length!==1)info.framesWithSeparatedParts++;
   const skull=M.head.map((v,i)=>v||M.ears[i]);
   const holes=cc(skull,true).filter(c=>!c.includes(0));
   info.skullVoids+=holes.length;
   mark(cc(skull).length===1&&holes.length===0,label+' head and ears');
   const meanX=c=>count(c.map(i=>i%128))/c.length;
   P.ears.sort((a,b)=>meanX(a)-meanX(b));
   const entries=[['earNear',P.ears[0],M.head],['earFar',P.ears[1],M.head],...['head','tail','fore','hind'].map(n=>[n,P[n][0],M.body])];
   for(const [name,part,target] of entries){
    if(!part)continue;
    let base=shiftedOverlap(part,target,0,0),minimum=Infinity;
    info.jointCount++;if(!base)info.zeroOverlaps++;
    for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)if(x||y){
     const n=shiftedOverlap(part,target,x,y);
     info.offsetCases++;if(n===0)info.zeroOverlapOffsets++;minimum=Math.min(minimum,n);
    }
    out.aligned.push(base);out.shiftedMin.push(minimum);
    let m=info.lowest[name]||={aligned:Infinity,shifted:Infinity};
    if(base<m.aligned){m.aligned=base;m.frame=label}
    if(minimum<m.shifted){m.shifted=minimum;m.stressFrame=label}
    mark(base>0&&minimum>0,label+' '+name+' loses contact');
   }
  }
  if(!['sit','sleep'].includes(move)){
    for(const start of [0,16]){
     const ys=phase.slice(start,start+16).map(s=>s.center),back=phase.slice(start,start+16).map(s=>s.back);
     for(let t of [ys,back])mark(t[2]===Math.max(...t)&&t[10]===Math.min(...t),id+' body low/high mismatch at '+start);
    }
  }
  delete r.maxSeamDistance;
 }
 assert.equal(info.jointCount,2304);assert.equal(info.offsetCases,55296);
 info.order=['earNear','earFar','head','tail','fore','hind'];
 info.metric='Opaque pixel overlap with parent. Ears attach to head; all remaining named groups to body. Offsets are per child, dx and dy each in [-2,2], excluding (0,0).';
 info.ok=info.errors.length===0&&info.skippedBeats===0&&info.zeroOverlaps===0&&info.zeroOverlapOffsets===0;
 if(args.includes('--json'))console.log(JSON.stringify(info));else{let {groups,...brief}=info;console.log(brief)}
 if(!info.ok)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
