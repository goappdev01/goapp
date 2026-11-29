import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),{React,createRoot,document,evaluate,ts}=h;
const all=n=>[n,...(n.childNodes??[]).flatMap(all)];
const native=name=>({children,...props})=>React.createElement('div',{ref:node=>{if(node)node.props={name,...props};}},children);
const imports={'react-native':{View:native('View'),useWindowDimensions:()=>({width:390,height:844})},'../ui/GoCloseButton':{GO_NAVIGATION_SIZE:64},'../ui/GoNavigationHand':{GoNavigationHand:React.createContext('right')},'../ui/GoNavigationFloating':{GoNavigationFloating:native('GoNavigationFloating')}};
const {AdminModulesFrame,adminModulesNavigationLayout,AdminModuleScrollEndPaddingContext}=evaluate('components/empresa/AdminModulesFrame.tsx',imports);

test('module viewport keeps its full measured height and both controls use the existing overlay and preference keys',async()=>{
 const host=document.createElement('div'),root=createRoot(host);
 const Scroll=native('ScrollView');function Content(){return React.createElement(Scroll,{contentContainerStyle:{paddingBottom:React.useContext(AdminModuleScrollEndPaddingContext)}},'Modules');}
 try{await React.act(async()=>root.render(React.createElement(AdminModulesFrame,{controls:React.createElement('span',null,'Back / Close')},React.createElement(Content))));
  let frame=all(host).find(n=>n.props?.testID==='admin-modules-frame');
  await React.act(async()=>frame.props.onLayout({nativeEvent:{layout:{width:320,height:600}}}));
  const floating=all(host).find(n=>n.props?.name==='GoNavigationFloating').props;
  assert.equal(floating.screenKey,'admin_dashboard');assert.equal(floating.buttonKey,'main');assert.equal(floating.safeArea,false);assert.equal(floating.width,64);assert.equal(floating.height,138);assert.equal(floating.keyboardResponsive,true);
  assert.equal(floating.avoidRects,undefined);assert.equal(floating.protectedBottom,undefined);
  assert.equal(all(host).filter(n=>n.props?.name==='GoNavigationFloating').length,1);
  const content=all(host).find(n=>n.props?.testID==='admin-modules-content');assert.equal(content.props.style.flex,1);assert.equal(content.props.style.paddingBottom,undefined);
  assert.equal(all(host).find(n=>n.props?.name==='ScrollView').props.contentContainerStyle.paddingBottom,178);
  assert.ok(all(host).every(n=>!n.props?.style?.paddingBottom));assert.match(host.textContent,/Back \/ Close/);
  await React.act(async()=>frame.props.onLayout({nativeEvent:{layout:{width:320,height:431}}}));
  const compact=all(host).find(n=>n.props?.name==='GoNavigationFloating').props;
  assert.equal(compact.width,138);assert.equal(compact.height,64);assert.equal(compact.avoidRects,undefined);
  assert.equal(all(host).find(n=>n.props?.name==='ScrollView').props.contentContainerStyle.paddingBottom,104);
  assert.equal(content.props.style.paddingBottom,undefined);
 }finally{await React.act(async()=>root.unmount());}
});

test('no content exclusion blocks safe preferred positions; scroll-end padding protects the final controls without reducing the viewport',()=>{
 const source=readFileSync('components/DraggableFAB.tsx','utf8'),ast=ts.createSourceFile('fab.tsx',source,99,true,4);
 const fn=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='settleClearPosition');assert.ok(fn);
 const context={};vm.runInNewContext(ts.transpileModule(fn.getText(ast)+'\nresult=settleClearPosition;',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText,context);
 for(const width of [320,360,390,430,768])for(const height of [300,480,650,800])for(const hand of ['left','right']){
  const layout=adminModulesNavigationLayout(width,height),minL=0,maxL=width-layout.navigationWidth,minT=0,maxT=height-layout.navigationHeight,originX=hand==='left'?20:width-layout.navigationWidth-20,originY=height-24-layout.navigationHeight;
  assert.equal(layout.contentHeight,height);assert.equal(layout.contentWidth,width);assert.equal(layout.scrollEndPadding,layout.navigationHeight+40);
  for(const [x,y] of [[originX,originY],[12,50],[width-70,height/2],[maxL,maxT]]){
   const left=Math.max(minL,Math.min(maxL,x)),top=Math.max(minT,Math.min(maxT,y));
   const resolved=context.result(left,top,originX,originY,layout.navigationWidth,layout.navigationHeight,minL,maxL,minT,maxT,[]);
   assert.equal(resolved.x,left);assert.equal(resolved.y,top);assert.ok(resolved.y+layout.navigationHeight<=height);assert.ok(resolved.x>=0&&resolved.x+layout.navigationWidth<=width);
  }
  const lastActionBottom=height-layout.scrollEndPadding,defaultOverlayTop=height-24-layout.navigationHeight;
  assert.ok(lastActionBottom<defaultOverlayTop,'At scroll end, the final actions can move fully above the default floating controls');
 }
});
