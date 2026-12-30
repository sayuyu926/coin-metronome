/* Static regression checks run without browser binaries. Real UI smoke:
   python tests/ui-smoke.py (see docstring). No network or external packages. */
import {readFileSync, existsSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const base = dirname(dirname(fileURLToPath(import.meta.url)));
const root = process.argv[2] ? resolve(process.argv[2]) : existsSync(join(base,'dist/index.html')) ? join(base,'dist') : base;
const css = n => readFileSync(join(root,n),'utf8');
const view = css('view-modes.css'), theme = css('theme-ui.css'), map = css('map-ui.css');
// Check nesting balance and required fallback declarations in touched CSS.
for (const source of [view,theme,map]) {
  let balance=0;
  for(const ch of source.replace(/\/\*[\s\S]*?\*\//g,'')){
    if(ch==='{')balance++;
    if(ch==='}')assert.ok(--balance>=0,'Unexpected closing CSS brace');
  }
  assert.equal(balance,0);
}
assert.match(view,/min-height:calc\(100vh - 76px\);min-height:calc\(100dvh - 76px\)/);
assert.match(view,/@supports not \(height:100dvh\)/);
assert.match(theme,/@supports not \(color:light-dark\(#000,#fff\)\)/);
assert.match(theme,/@supports not \(color:color-mix\(in srgb,#000,#fff\)\)/);
assert.match(theme,/max-height:calc\(100vh - 28px\);max-height:calc\(100dvh - 28px\)/);
assert.match(map,/max-height:min\(46vh,470px\);max-height:min\(46dvh,470px\)/);
assert.match(view,/body:not\(\.basic\) #cells button\{min-width:44px;min-height:44px\}/);
assert.match(theme,/\.rm-root \.rm-block::before\{background:var\(--gold\)/);
assert.match(map,/height:var\(--rm-height,60%\);min-height:20px/);
assert.match(map,/\.rm-root \.rm-block\.rm-playing\{color:var\(--on\)\}/);
assert.match(map,/\.rm-root \.rm-block\.rm-playing::before\{[^}]*box-shadow:inset 0 0 0 2px var\(--on\)/);
const lum=h=>h.slice(1).match(/../g).map(x=>parseInt(x,16)/255)
  .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
  .reduce((v,x,i)=>v+x*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
const source=css('theme-ui.js');
const palette=['#000000','#ffffff','#ff0000','#00ff00','#0000ff','#808080','#123456','#f2b93b'];
let min=100, combos=0;
for(const bg of palette) for(const accent of palette){
  const vars={};
  const rootNode={dataset:{},style:{removeProperty(k){delete vars[k]},setProperty(k,v){vars[k]=v}}};
  runInNewContext(source,{
    document:{documentElement:rootNode,readyState:'loading',addEventListener(){}},
    localStorage:{getItem(){return JSON.stringify({id:'custom',background:bg,accent})}}
  });
  const ratio=contrast(vars['--on'],vars['--gold']);
  assert.ok(ratio>=4.5,JSON.stringify({bg,accent,ratio}));
  min=Math.min(min,ratio);combos++;
}
const fixed=[
  ['#18241c','#7fa590'],
  ['#251d33','#b2a0d0']
];
for(const [foreground,background] of fixed) assert.ok(contrast(foreground,background)>=4.5);
console.log(JSON.stringify({status:'passed',customPalettes:combos,minCustomGoldContrast:+min.toFixed(2),
  fixedGreenContrast:+contrast(...fixed[0]).toFixed(2),fixedPurpleContrast:+contrast(...fixed[1]).toFixed(2),
  cssFallbacksAndBalancedBraces:true,mobileTouchRule:true,
  limitation:'Static checks do not verify browser layout/rendering or legacy browser behaviour.'},null,2));
