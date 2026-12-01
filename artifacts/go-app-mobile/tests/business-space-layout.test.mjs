import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const scope={exports:{}};vm.runInNewContext(compile(fs.readFileSync('lib/businessSpaceLayout.ts','utf8')),scope);
const {businessSpaceMetrics,businessControlScrollDelta}=scope.exports;
test('compact number sizing stays stable on iPhone/tablet and grows with accessible text',()=>{
 for(const width of [320,375,390,430,768,1024]){const m=businessSpaceMetrics(1);const available=Math.min(width-80,m.maxWidth)-8,zone=available-m.numberWidth-m.gap;assert.equal(m.numberWidth,76);assert.equal(m.fieldHeight,38);assert.ok(zone>m.numberWidth);assert.ok(m.maxWidth<=640);assert.ok(m.fieldHeight+6>=44);}
 const large=businessSpaceMetrics(2);assert.ok(large.numberWidth>76);assert.ok(large.fieldHeight>38);assert.ok(large.labelHeight>28);
});
test('saved floating positions on either side leave a focused field visible by scrolling content only',()=>{
 const viewport={x:0,y:100,width:390,height:600};
 for(const x of [0,310])for(const y of [180,350,530]){
  const obstacle={x,y,width:64,height:136},control={x:16,y:y+30,width:350,height:38};
  const delta=businessControlScrollDelta(viewport,control,obstacle),after=control.y-delta;
  assert.ok(after>=viewport.y+8);assert.ok(after+control.height<=viewport.y+viewport.height-8);
  assert.ok(after+control.height<=obstacle.y-8||after>=obstacle.y+obstacle.height+8);
  assert.equal(obstacle.x,x);assert.equal(obstacle.y,y);
 }
 assert.equal(businessControlScrollDelta(viewport,{x:16,y:350,width:70,height:38},{x:310,y:350,width:64,height:136}),0);
});
test('actual wizard reveal uses measured custom bounds, ignores stale focus and can reveal a control below top-pinned navigation',()=>{
 const source=fs.readFileSync('components/empresa/EmpresaConfigScreen.tsx','utf8'),ast=ts.createSourceFile('screen.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let declaration;
 const walk=n=>{if(ts.isVariableDeclaration(n)&&n.name.getText(ast)==='revealSpaceField')declaration=n;ts.forEachChild(n,walk)};walk(ast);
 const scrolls=[],tops=[],input={y:250,focused:true,isFocused(){return this.focused},measureInWindow(fn){fn(20,this.y,320,38)}};
 const target={exports:{},useCallback:fn=>fn,businessControlScrollDelta,activeNewInput:{current:null},activeReveal:{current:null},revealSequence:{current:0},scrollOffset:{current:100},wizardActionHeight:80,insets:{bottom:34},spaceTopRequest:{current:null},setSpaceContentTop:fn=>tops.push(fn(0)),setSpaceNavigationHeight(){},floatingNavigationRef:{current:{measureInWindow:fn=>fn(310,230,64,136)}},scrollRef:{current:{measureInWindow:fn=>fn(0,100,390,600),scrollTo:arg=>scrolls.push(arg)}}};
 vm.runInNewContext(compile('const '+declaration.getText(ast)+';exports.reveal=revealSpaceField;'),target);target.exports.reveal(input);assert.ok(scrolls.length);assert.equal(scrolls[0].animated,false);
 let delayed;input.measureInWindow=fn=>delayed=fn;target.exports.reveal(input);input.focused=false;delayed(20,250,320,38);assert.equal(scrolls.length,1);
 input.focused=true;input.y=120;input.measureInWindow=fn=>fn(20,input.y,320,38);target.scrollOffset.current=0;target.floatingNavigationRef.current.measureInWindow=fn=>fn(310,100,64,136);target.exports.reveal(input);assert.ok(tops[0]>0);assert.equal(scrolls.length,1);
});

test('last-group fields and Add can scroll clear of either floating column on iPhone/tablet without moving saved positions',()=>{
 for(const [width,height]of [[320,340],[390,500],[768,700],[1024,850]])for(const left of [true,false])for(const fraction of [0,.5,1]){
  const viewport={x:0,y:100,width,height},floating={x:left?0:width-64,y:100+(height-136)*fraction,width:64,height:136},saved=JSON.stringify(floating);
  for(const controlHeight of [38,44]){const control={x:16,y:floating.y+48,width:width-32,height:controlHeight},delta=businessControlScrollDelta(viewport,control,floating),after=control.y-delta;assert.ok(after>=viewport.y+12);assert.ok(after+controlHeight<=viewport.y+height-12);assert.ok(after+controlHeight<=floating.y-12||after>=floating.y+floating.height+12);}
  assert.equal(JSON.stringify(floating),saved);
 }
});
