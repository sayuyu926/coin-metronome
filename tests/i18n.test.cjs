/* node --test tests/i18n.test.cjs */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const D=require('../i18n-dict.js'),I=require('../i18n.js'),ROOT=path.join(__dirname,'..'),HAN=/\p{Script=Han}/u,LANGS=['en','ja','de'];
const slots=s=>(s.match(/\{\w+[*~-]?\}/g)||[]).sort().join();

/* every text literal with Chinese in the page and its scripts; `…${x}…` becomes "…{}…" */
function literals(){
  const out=new Map(),add=(s,f)=>{s=s.trim();if(HAN.test(s)&&!out.has(s))out.set(s,f)};
  const html=(h,f)=>{for(const m of h.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]*)/g))add(m[1],f);for(const p of h.replace(/<[^>]*(>|$)/g,'\u0001').split('\u0001'))add(p,f)};
  const put=(s,f)=>{const a=/^" (?:aria-label|title)="(.*)$/.exec(s);a?add(a[1],f):/<|" /.test(s)?html(s,f):add(s,f)};
  const js=(src,f)=>{let i=0,prev='';const n=src.length;
    const str=()=>{const q=src[i++];let s='';while(i<n&&src[i]!==q){if(src[i]==='\\'){s+=src[i+1];i+=2}else s+=src[i++]}i++;put(s,f)};
    const tpl=()=>{let s='';i++;while(i<n&&src[i]!=='`'){if(src[i]==='\\'){s+=src[i+1];i+=2}else if(src[i]==='$'&&src[i+1]==='{'){i+=2;let d=1;s+='{}';while(i<n&&d){const c=src[i];if(c==='`'){tpl();continue}if(c==="'"||c==='"'){str();continue}if(c==='{')d++;if(c==='}')d--;i++}}else s+=src[i++]}i++;put(s,f)};
    while(i<n){const c=src[i];if(c==='/'&&src[i+1]==='/'){while(i<n&&src[i]!=='\n')i++;continue}if(c==='/'&&src[i+1]==='*'){i=src.indexOf('*/',i)+2;continue}
      if(c==='/'&&(!prev||/[=(,:;!&|?{}[]/.test(prev))){let k=i+1,cl=false;while(k<n&&(src[k]!=='/'||cl)){if(src[k]==='\\')k++;else if(src[k]==='[')cl=true;else if(src[k]===']')cl=false;k++}i=k+1;prev='x';continue}
      if(c==='`'){tpl();prev='x';continue}if(c==="'"||c==='"'){str();prev='x';continue}if(!/\s/.test(c))prev=c;i++}};
  const page=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
  html(page.replace(/<script[^>]*>[\s\S]*?<\/script>|<style>[\s\S]*?<\/style>|<!--[\s\S]*?-->|<meta[^>]*>/g,''),'index.html');
  for(const m of page.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g))js(m[1],'index.html');
  const cities=/const CITY=\{([\s\S]*?)\};/.exec(page)[1];for(const m of cities.matchAll(/([^\s,:[\]{}]+):\[/g))add(m[1],'index.html');
  for(const f of fs.readdirSync(ROOT))if(f.endsWith('.js')&&!/^i18n/.test(f))js(fs.readFileSync(path.join(ROOT,f),'utf8'),f);
  return out;
}
test('dictionary: four columns, no gaps, same slots, no duplicates',()=>{
  const seen=new Set();for(const r of D.rows){assert.equal(r.length,4,r[0]);assert.ok(!seen.has(r[0]),'twice: '+r[0]);seen.add(r[0]);
    for(const v of r.slice(1)){assert.ok(v.trim(),'empty: '+r[0]);assert.equal(slots(v),slots(r[0]),r[0])}
    for(const v of [r[1],r[3]])assert.ok(!HAN.test(v),'Chinese left in: '+v)}
  assert.deepEqual(Object.keys(D.LANGS),['zh-Hant','en','ja','de'])});
test('every Chinese text in the code is in the dictionary',()=>{
  const keys=D.rows.map(r=>r[0].replace(/\{\w+[*~-]?\}/g,'\u0001')),bad=[],all=literals();assert.ok(all.size>400,'found only '+all.size);
  for(const [s,f] of all){if(D.INTERNAL.includes(s)||/使用者貼了一個音樂串流連結|^內是資料|^規則：/.test(s))continue;
    const whole=s.replace(/\{\}/g,'\u0001');if(I.known(s)||I.known(s.replace(/\{\}/g,'7')))continue;
    // pieces glued together at run time: each piece must be part of an entry
    const ok=whole.split(/[\u0001｜・　]|，(?=$)|^[，。]/).every(p=>!HAN.test(p)||keys.some(k=>k.includes(p.trim()))||I.known(p.trim()));if(!ok)bad.push(f+': '+s)}
  assert.deepEqual(bad,[])});
test('composed texts',()=>{const cases=[
  ['附點四分音符 = 88 BPM・每小節 2 大拍・2 個節拍位置',{en:'Dotted quarter note = 88 BPM · 2 main beats per bar · 2 clicks',de:'Punktierte Viertel = 88 BPM · 2 Hauptschläge pro Takt · 2 Klicks',ja:'付点4分音符 = 88 BPM・1小節に大きな拍2つ・クリック2か所'}],
  ['♩ = 92 BPM，4/4，降 E 大調，附 YouTube 影片',{en:'♩ = 92 BPM, 4/4, E♭ major, with YouTube video',de:'♩ = 92 BPM, 4/4, Es-Dur, mit YouTube-Video'}],
  ['第 3 格，靜音（僅大拍時不播放）',{en:'Box 3, silent (not played with main beats only)'}],
  ['速度信心 需核對・也可能是 220 BPM・拍號待確認',{en:'tempo confidence please check · Maybe 220 BPM · meter unconfirmed'}],
  ['3:20・12 段・80–96 BPM・未儲存',{en:'3:20 · 12 sections · 80–96 BPM · not saved'}],
  ['♩. 附點四分音符',{en:'♩. Dotted quarter note'}],['也可能是 B 小調',{de:'Vielleicht h-Moll'}],
  ['匯入失敗：不是支援的節拍時間軸 JSON 格式。',{en:'Import failed: This is not a supported timeline JSON file.'}],
  ['匯入失敗：Unexpected token',{en:'Import failed: Unexpected token'}],
  ['台北　14:20　晴　23°C',{en:'Taipei\u200314:20\u2003Clear\u200323°C'}]];
  for(const [s,o] of cases)for(const [l,v] of Object.entries(o))assert.equal(I.t(s,l),v)});
test('names typed by a person stay as they are',()=>{
  for(const n of ['開始','靜音','我的歌・四分音符','速度','练习 1','さくら'])for(const l of LANGS){assert.equal(I.name(n,l),n);assert.equal(I.name(n+'　92 BPM',l),n+'　92 BPM')}
  assert.equal(I.t('已套用「開始」。','en'),'Applied “開始”.');assert.equal(I.t('已儲存「靜音，{x}」。','de'),'„靜音，{x}“ gespeichert.');
  assert.equal(I.t('刪除已儲存的「速度」？','en'),'Delete the saved “速度”?');assert.equal(I.name('92 BPM 的歌','de'),'Lied mit 92 BPM')});
test('sentences the page puts together',()=>{
  for(const s of ['正在分析整首樂曲… 37%','正在解碼整個音檔… 1%','正在逐段找出拍點、速度與拍號… 5%','正在準備完整音訊… 1%','套用先前載入的手動修正時間軸… 90%','完成・3 個段落','♩ = 92 BPM，4/4，附 YouTube 影片。影片還沒對齊，先點 4 下再分享會更好。','♩. = 81 BPM，6/8，2+1，只打大拍，附 YouTube 影片。影片還沒對齊，先點 4 下再分享會更好。',
    '第 1 段起點','第 12 段 BPM','第 2 段拍號','第 2 段主拍單位','第 2 段第一拍位置','速度信心 中等・也可能是 104 BPM・拍號待確認','聽不到拍點，沿用原本的速度','完整樂曲已分析；拍號、強拍與變速位置為推測，請於時間軸修正。','聽不出可靠的拍點，已保留原本的速度與拍號。','已複製，貼給好友或學生就可以。清單裡另一首「Étude 3」沒有更動。','請複製上面的連結，貼給好友或學生。清單裡另一首「My song」沒有更動。'])
    for(const l of ['en','ja','de']){assert.ok(I.known(s,l),l+' '+s);const v=I.t(s,l);assert.notEqual(v,s);if(l!=='ja')assert.ok(!/\p{Script=Han}/u.test(v),v)}
  assert.equal(I.t('正在分析整首樂曲… 37%','en'),'Analyzing the whole piece… 37%')});
test('only the exact names of the page are its own',()=>{
  for(const n of ['錄音 ABC','錄音 12/31','YouTube 影片 我的','YouTube 影片 abc','快 81 BPM 的歌','8 BPM 的歌','我的即時聆聽'])for(const l of LANGS){assert.equal(I.name(n,l),n);if(l!=='zh-Hant')assert.ok(I.t(`已套用「${n}」。`,l).includes(n))}
  assert.equal(I.name('錄音 12/31 09:05','en'),'Recording 12/31 09:05');assert.equal(I.name('YouTube 影片 dQw4w9WgXcQ','en'),'YouTube video dQw4w9WgXcQ');assert.equal(I.t('已儲存「81 BPM 的歌」。','en'),'Saved “Song at 81 BPM”.')});
test('a text field shows the translation and gives the original back',()=>{
  const f={value:''},node={dataset:{},childNodes:[]};I.fill(f,'81 BPM 的歌');assert.equal(I.typed(f),'81 BPM 的歌');
  global.NodeFilter={};global.document={documentElement:{},body:node,title:'',getElementById:()=>null,createTreeWalker:()=>({nextNode:()=>null})};
  try{I.set('en');assert.equal(f.value,'Song at 81 BPM','an untouched field follows the language');assert.equal(I.typed(f),'81 BPM 的歌');f.value='Recording ABC';I.set('de');assert.equal(f.value,'Recording ABC','typed text stays');assert.equal(I.typed(f),'Recording ABC');I.fill(f,'');assert.equal(I.typed(f),'')}finally{I.set('zh-Hant');delete global.document;delete global.NodeFilter}});
test('Traditional Chinese is untouched, unknown text is kept and reported',()=>{
  for(const r of D.rows)assert.equal(I.t(r[0],'zh-Hant'),r[0]);
  I.missing.clear();assert.equal(I.t('從沒見過的字','en'),'從沒見過的字');assert.deepEqual([...I.missing],['從沒見過的字'])});
