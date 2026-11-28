import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),{React,createRoot,document,evaluate,ts}=h;
const all=n=>[n,...(n.childNodes??[]).flatMap(all)];
const native=name=>({children,...props})=>React.createElement('div',{ref:node=>{if(node)node.props={name,...props};}},children);
const imports={'react-native':{View:native('View'),useWindowDimensions:()=>({width:390,height:844})},'../ui/GoCloseButton':{GO_NAVIGATION_SIZE:64},'../ui/GoNavigationHand':{GoNavigationHand:React.createContext('right')},'../ui/GoNavigationFloating':{GoNavigationFloating:native('GoNavigationFloating')}};
const {AdminModulesFrame,adminModulesNavigationLayout}=evaluate('components/empresa/AdminModulesFrame.tsx',imports);

test('module viewport and both controls use measured local bounds, existing preference keys and the existing floating system',async()=>{
 const host=document.createElement('div'),root=createRoot(host);
 try{await React.act(async()=>root.render(React.createElement(AdminModulesFrame,{controls:React.createElement('span',null,'Back / Close')},React.createElement('span',null,'Modules'))));
  let frame=all(host).find(n=>n.props?.testID==='admin-modules-frame');
  await React.act(async()=>frame.props.onLayout({nativeEvent:{layout:{width:320,height:600}}}));
  const floating=all(host).find(n=>n.props?.name==='GoNavigationFloating').props;
  assert.equal(floating.screenKey,'admin_dashboard');assert.equal(floating.buttonKey,'main');assert.equal(floating.safeArea,false);assert.equal(floating.width,64);assert.equal(floating.height,138);assert.equal(floating.keyboardResponsive,true);
  assert.equal(floating.avoidRects[0].height,430);assert.equal(floating.avoidRects[0].width,320);
  assert.equal(all(host).filter(n=>n.props?.name==='GoNavigationFloating').length,1);
  assert.ok(all(host).some(n=>n.props?.style?.paddingBottom===170));assert.match(host.textContent,/Back \/ Close/);
  await React.act(async()=>frame.props.onLayout({nativeEvent:{layout:{width:320,height:431}}}));
  const compact=all(host).find(n=>n.props?.name==='GoNavigationFloating').props;
  assert.equal(compact.width,138);assert.equal(compact.height,64);assert.equal(compact.avoidRects[0].height,335);
 }finally{await React.act(async()=>root.unmount());}
});

test('the existing collision solver keeps saved or default navigation clear of card content in either hand and usual mobile sizes',()=>{
 const source=readFileSync('components/DraggableFAB.tsx','utf8'),ast=ts.createSourceFile('fab.tsx',source,99,true,4);
 const fn=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='settleClearPosition');assert.ok(fn);
 const context={};vm.runInNewContext(ts.transpileModule(fn.getText(ast)+'\nresult=settleClearPosition;',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,context);
 for(const width of [320,360,390,430,768])for(const height of [300,480,650,800])for(const hand of ['left','right']){
  const layout=adminModulesNavigationLayout(width,height),minL=0,maxL=width-layout.navigationWidth,minT=0,maxT=height-layout.navigationHeight,originX=hand==='left'?20:width-layout.navigationWidth-20,originY=height-24-layout.navigationHeight;
  for(const [x,y] of [[originX,originY],[12,50],[width-70,height/2],[maxL,maxT]]){
   const resolved=context.result(x,y,originX,originY,layout.navigationWidth,layout.navigationHeight,minL,maxL,minT,maxT,layout.avoidRects);
   assert.ok(resolved.y>=layout.contentHeight+2);assert.ok(resolved.y+layout.navigationHeight<=height);assert.ok(resolved.x>=0&&resolved.x+layout.navigationWidth<=width);
  }
 }
});
