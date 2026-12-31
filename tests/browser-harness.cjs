/* Does the browser suite really fail when something is wrong?   node tests/browser-harness.cjs
   Errors are put into a page no check looks at; every such run has to end with a non-zero exit code. */
'use strict';
const {spawn}=require('node:child_process'),path=require('node:path');
const run=(group,INJECT='')=>new Promise(done=>{const p=spawn(process.execPath,[path.join(__dirname,'browser-audio.cjs'),group],{env:{...process.env,INJECT}});let out='';for(const s of [p.stdout,p.stderr])s.on('data',d=>out+=d);p.on('close',code=>done({code,out}))});
(async()=>{let bad=0;const list=[['nothing wrong','self','',0,/all passed/],['page error on another page','self','pageerror',1,/FAIL no errors on any of 2 pages.*injected/],['page crash','self','crash',1,/page crashed/],['exception in the test','self','throw',1,/injected/],['no checks at all','self','nochecks',1,/ran no checks/],['unknown group','nosuch','',1,/unknown group/]];
  for(const [name,group,inject,code,text] of list){const r=await run(group,inject),good=r.code===code&&text.test(r.out);if(!good)bad++;console.log((good?'ok   ':'FAIL ')+name+'  exit '+r.code+(good?'':'\n'+r.out))}
  process.exitCode=bad?1:0})();
