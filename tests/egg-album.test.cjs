/* What the adventure album keeps: node --test tests/egg-album.test.cjs */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{store,inTurn,KEY,IDS,NAMES}=require('../egg-album.js'),I18n=require('../i18n.js');
const box=(o={})=>({o,getItem:k=>k in o?o[k]:null,setItem(k,v){o[k]=String(v)}});
test('first find, more of the same, and the date of the first one',()=>{let now=1000;const b=box(),s=store(b,()=>now);assert.equal(s.count,0);assert.deepEqual(s.add('duck'),null,'unknown names are not kept');assert.deepEqual(s.add('ducks'),{id:'ducks',fresh:true,full:false});now=2000;assert.deepEqual(s.add('ducks'),{id:'ducks',fresh:false,full:false});
  assert.deepEqual(s.found,{ducks:{n:2,first:1000}});assert.equal(s.count,1);assert.deepEqual(store(b).found,s.found,'the same after a reload');assert.deepEqual(Object.keys(b.o),[KEY],'nothing else is written')});
test('the sixteenth is the last, and only once',()=>{const s=store(box());const r=IDS.map(id=>s.add(id));assert.deepEqual(r.map(x=>x.full),[...Array(15).fill(false),true]);assert.equal(s.count,16);assert.equal(s.add('pet').full,false)});
test('two tabs: neither loses what the other found',()=>{const b=box(),x=store(b,()=>1),y=store(b,()=>2);x.add('star');y.add('pet');x.add('star');y.add('star');assert.deepEqual(store(b).found,{pet:{n:1,first:2},star:{n:3,first:1}})});
test('writing waits for its turn, and is done exactly once with, without and with refused locks',async()=>{
  const order=[];let tail=Promise.resolve();const locks={request:(k,f)=>tail=tail.then(f)};await Promise.all([1,2,3].map(i=>inTurn(locks,()=>{order.push(i);return i},5)));assert.deepEqual(order,[1,2,3]);
  for(const l of [undefined,{},{request(){throw Error('no')}},{request:()=>Promise.reject(Error('no'))}]){let n=0;assert.equal(await inTurn(l,()=>++n),1);await new Promise(r=>setTimeout(r,5));assert.equal(n,1)}
  await assert.rejects(inTurn(undefined,()=>{throw Error('job')}))});
test('cleared means cleared',()=>{const b=box(),s=store(b);s.add('star');s.reset();assert.equal(s.count,0);assert.equal(store(b).count,0);assert.ok(s.add('star').fresh)});
test('broken or foreign data is left out, the rest stays',()=>{
  for(const raw of ['','null','[]','{','7','{"found":7}'])assert.equal(store(box({[KEY]:raw})).count,0,raw);
  const s=store(box({[KEY]:JSON.stringify({v:1,found:{star:{n:2,first:5},pet:{n:-1,first:5},ducks:{n:1},dance:{n:1.5,first:5},greet:'x',nobody:{n:1,first:5},__proto__:{n:1,first:5}}})}));assert.deepEqual(s.found,{star:{n:2,first:5}})});
test('no storage at all: it still counts until the page is closed',()=>{const bad={getItem(){throw Error('no')},setItem(){throw Error('no')}};for(const b of [bad,null]){const s=store(b);s.add('star');s.add('star');s.add('pet');assert.equal(s.count,2);assert.equal(s.found.star.n,2)}});
test('every name and hint in all four languages, and no two names alike',()=>{for(const l of ['en','ja','de']){const n=Object.values(NAMES).map(x=>{assert.ok(I18n.known(x,l),x);return I18n.t(x,l)});assert.equal(new Set(n).size,16,l);for(const s of ['冒險收藏冊','已收集 5/16','發現 3 次','3 次','樹林・河邊','晴天・多雲・起霧','大約每隔 10～20 秒，會在小節第一拍出現小動畫；不會發出聲音。'])assert.ok(I18n.known(s,l)&&(l==='ja'||!/\p{Script=Han}/u.test(I18n.t(s,l))),l+' '+I18n.t(s,l))}});
