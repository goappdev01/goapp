import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/landing-qr-fixture.cjs'),ts=require('typescript');
const policy=h.load('components/landing/landingPanels.ts');
const node=(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)});
const scope={exports:{},require:n=>n==='react'?{default:{createElement:node},createElement:node}:n==='react-native'?{View:'View',Text:'Text'}:n==='./landingPanels'?policy:n==='./landingResponsiveLayout'?h.load('components/landing/landingResponsiveLayout.ts'):n==='@/components/ui/GoPressable'?{GoPressable:'Button'}:undefined};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/landing/LandingPanelCommands.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText,scope);
const commands=['changes','visit','task','actions'].map(key=>({key,heading:key,title:key,color:'#ffff00',count:1,expanded:false,onPress(){}}));
function boxes(tree,parent={x:0,y:0,width:0,height:0}){if(!tree||typeof tree!=='object')return [];const style=Array.isArray(tree.props.style)?Object.assign({},...tree.props.style.filter(Boolean)):tree.props.style??{},rect={x:parent.x+(style.left??0),y:parent.y+(style.top??0),width:typeof style.width==='number'?style.width:parent.width,height:typeof style.height==='number'?style.height:parent.height};return [...(tree.type==='Button'?[{key:tree.props.testID,...rect}]:[]),...tree.children.flatMap(n=>boxes(n,rect))];}
test('real command renderer keeps primary selectors above ACCIONES directly beneath CAMBIOS at the bell edge',()=>{
 for(const d of h.devices.slice(0,4))for(const hand of ['right','left'])for(const dy of [-70,0,70])for(const extra of [false,true]){
  const f=h.fixture(d,'estandar','ADMIN',hand,{landingOrbitDrag:{position:{x:0,y:dy}}}),bell=policy.landingPaintedBell(f.compactLandingGeometry.directTools,f.ctx.fourthLevel.visualSize,{x:0,y:dy});
  const base=policy.landingActionPanelFrames(f.landingPanels,undefined,extra),p=policy.landingBellPanelFrames(base,{bell,frame:f.landingFrame,screenHeight:d.height,safeTop:d.insets.top,offsetY:f.landingOffsetY});
  const tree=scope.exports.LandingPanelCommands({frame:p.commands,commands:extra?commands:commands.slice(0,3)}),painted=boxes(tree);assert.equal(painted.length,extra?4:3);
  const origin=(f.landingFrame.virtual?f.landingFrame.top:0)+f.landingOffsetY;
  if(extra){
   const actions=painted.find(b=>b.key==='landing-command-actions'),changes=painted.find(b=>b.key==='landing-command-changes');
   assert.ok(Math.abs(actions.y+actions.height+origin-(bell.y-6))<.001);
   assert.ok(changes&&actions.x===changes.x&&actions.y>=changes.y+changes.height,'ACCIONES is in the left column below CAMBIOS');
   for(const button of painted.filter(b=>b.key!=='landing-command-actions'))assert.ok(button.y+button.height+origin<=actions.y+origin+.001);
  }else for(const button of painted)assert.ok(Math.abs(button.y+button.height+origin-(bell.y-6))<.001);
 }
});


test('Landing controls retain their approved positions across 60 profiles and restored movement',()=>{
 const crypto=require('node:crypto'),baseline=JSON.parse(fs.readFileSync('tests/helpers/landing-stabilization-frozen.json','utf8'));
 for(const row of baseline)for(const y of [0,55]){const f=h.fixture(h.devices[row.device],row.preset,row.profile,row.hand,{landingOrbitDrag:{position:{x:0,y}}});for(const [field,sha]of Object.entries(row.values))
  assert.equal(crypto.createHash('sha256').update(JSON.stringify(f[field])).digest('hex'),sha,row.device+' '+row.preset+' '+row.hand+' '+field);
 }
});
