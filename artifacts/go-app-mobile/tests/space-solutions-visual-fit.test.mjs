import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {spaceContextOrbitLayout} from '../components/espacios/spaceOrbit.ts';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs');
const {React,createRoot,document:dom,evaluate,rn}=h;
const baseline=JSON.parse(readFileSync(new URL('./fixtures/space-context-before-visual-20261204.json',import.meta.url)));
const near=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} != ${b}`);
async function fixture(kind,width,fontScale=1,height=844){
 const records=new Map(),calls=[];
 const native=name=>props=>{const key=React.useId();records.set(key,props);return React.createElement('div',{'data-record':key},props.children);};
 const host=Object.fromEntries(['View','Text','Pressable'].map(name=>[name,native(name)]));
 const nativeApi={...rn,...host,useWindowDimensions:()=>({width,height,fontScale})};
 const text=evaluate('components/espacios/SpaceSingleLineText.tsx',{'react-native':nativeApi});
 const {SpaceIncidentStages}=evaluate('components/espacios/SpaceIncidentStages.tsx',{'react-native':nativeApi,'../ui/GoPressable':{GoPressable:host.Pressable},'./incidentPresentation':{incidentPresentation:status=>({color:status==='resuelta'?'#15945b':status==='en_proceso'?'#e4a300':'#d52f40'})},'./SpaceSingleLineText':text});
 const geometry={spaceContextOrbitLayout,spaceOrbitLayout(){throw Error('wrong variant');},spaceOrbitPositions(){throw Error('wrong variant');},spaceCaptureOrbitLayout(){throw Error('wrong variant');},spaceCaptureOrbitPositions(){throw Error('wrong variant');}};
 const {SpaceOrbitWheel}=evaluate('components/espacios/SpaceOrbitWheel.tsx',{'react-native':nativeApi,'@/components/ui/GoPressable':{GoPressable:host.Pressable},'@expo/vector-icons':{Feather:host.View},'@/components/ai/GoAiIdentity':{GoAiIdentity:host.View},'./SpaceOrbitLabel':{SpaceOrbitLabel:host.Text,useSpaceOrbitTypography:()=>({base:16,fontSize:14,onMeasure(){}})},'./spaceOrbit':geometry});
 const actions=[{id:'manual',label:'Proponer',icon:'edit-3'},{id:'execute',label:'Ejecutar GO',icon:'send'},{id:'materials',label:'Materiales',icon:'shopping-bag'},{id:'tracking',label:'Seguimiento',icon:'activity'}];
 const container=dom.createElement('div'),root=createRoot(container);
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<8;i++)await Promise.resolve();});
 await settle(()=>root.render(kind==='stages'?React.createElement(SpaceIncidentStages,{statuses:['pendiente','asignada','en_proceso','resuelta'],value:null,onChange:v=>calls.push(v)}):kind==='heading'?React.createElement(text.SpaceSolutionsHeading):React.createElement(SpaceOrbitWheel,{actions,variant:'context',testPrefix:'visual',onAction:id=>calls.push(id),onGoAi:()=>calls.push('ai')})));
 const nodes=n=>[n,...n.childNodes.flatMap(nodes)],props=()=>nodes(container).map(n=>records.get(n.attributes?.['data-record'])).filter(Boolean);
 const get=id=>{const p=props().find(p=>p.testID===id);assert.ok(p,id);return p;};
 return{props,get,calls,settle,close:()=>settle(()=>root.unmount())};
}
test('context orbit enlarges the accepted baseline together, fits narrow iPhones and retains exact circular ratios',()=>{
 for(const before of baseline.cases){
  const after=spaceContextOrbitLayout(before.width,4);
  assert.ok(after.scale>1.11&&after.scale<=1.2);
  if(before.width>=390)near(after.scale,1.2);
  near(after.diameter/before.diameter,after.scale);near(after.radius/before.radius,after.scale);near(after.goDiameter/before.goDiameter,after.scale);
  near(after.diameter/after.radius,before.diameter/before.radius);near(after.goDiameter/after.radius,before.goDiameter/before.radius);
  assert.ok(2*after.radius+after.diameter<=before.width-16+.00001);near(after.minHeight,before.minHeight*after.scale);
  assert.ok(Math.sqrt(2)*after.radius>=after.diameter,'separate touch circles');
 }
});
test('rendered wheel retains gold centre and circles with centred text and no satellite icons',async()=>{
 for(const before of baseline.cases)for(const height of [568,667,844]){
  const f=await fixture('orbit',before.width,1,height),m=spaceContextOrbitLayout(before.width,4),factor=m.scale;
  near(f.get('visual-wheel').style.height,m.minHeight);
  const centre=f.get('visual-go').style;near(centre.width,before.goDiameter*factor);near(centre.width,centre.height);near(centre.borderWidth,5*factor);assert.equal(centre.backgroundColor,'#f9cb55');
  const ring=f.props().find(p=>p.style?.borderColor==='#cfe8ff');near(ring.style.width,2*before.radius*factor);near(ring.style.width,ring.style.height);near(ring.style.borderWidth,3*factor);
  for(const [index,id] of ['manual','execute','materials','tracking'].entries()){
   const p=f.get('visual-'+id),style=p.style;near(style.width,before.diameter*factor);near(style.width,style.height);near(style.borderRadius,style.width/2);
   const x=style.left+style.width/2,y=style.top+style.height/2;near(Math.hypot(x-m.centerX,y-m.centerY),m.radius);
   await f.settle(()=>p.onPress());
  }
  assert.deepEqual(f.calls,['manual','execute','materials','tracking']);
  const icons=f.props().filter(p=>p.name);assert.equal(icons.length,0);for(const id of ['manual','execute','materials','tracking']){const style=f.get('visual-'+id).style;assert.equal(style.paddingTop,0);assert.equal(style.paddingBottom,0);assert.equal(style.justifyContent,'center');}
  const labels=f.props().filter(p=>p.label);for(const label of labels)near(label.fontSize,14*factor);
  near(f.get('visual-go-identity').size,(before.goDiameter-8)*factor);await f.close();
 }
});
test('three state names fit on one line with a uniform size under measured native text scaling',async()=>{
 for(const width of [320,360,375,390,414,430])for(const scale of [1,1.15,1.3]){
  const f=await fixture('stages',width,scale),row=f.props().find(p=>p.onLayout),cellWidth=(width-32-12)/3-12;
  await f.settle(()=>row.onLayout({nativeEvent:{layout:{width:width-32}}}));
  const widths={'Pendientes':58,'En gestión':59,'Solucionadas':73};
  for(const probe of f.props().filter(p=>p.onTextLayout))await f.settle(()=>probe.onTextLayout({nativeEvent:{lines:[{width:widths[probe.children]*scale}]}}));
  const labels=f.props().filter(p=>p.numberOfLines===1);assert.equal(labels.length,3);assert.equal(new Set(labels.map(p=>p.style.fontSize)).size,1);
  for(const label of labels){assert.ok(label.style.fontSize<=11);assert.ok(widths[label.children]*scale*label.style.fontSize/11<=cellWidth+.01);assert.equal(label.adjustsFontSizeToFit,true);}
  for(const id of ['pending','active','solved'])assert.ok(f.get('space-stage-'+id).style.minHeight>=44);
  await f.close();
 }
});
test('heading fits a single row while keeping the settings clearance in all tested iPhone widths',async()=>{
 for(const width of [320,360,375,390,414,430])for(const scale of [1,1.15,1.3]){
  const f=await fixture('heading',width,scale),available=width-32-56;
  await f.settle(()=>f.props().find(p=>p.onLayout).onLayout({nativeEvent:{layout:{width:available}}}));
  await f.settle(()=>f.props().find(p=>p.onTextLayout).onTextLayout({nativeEvent:{lines:[{width:230*scale}]}}));
  const title=f.props().find(p=>p.accessibilityRole==='header');assert.equal(title.children,'Incidencias / Soluciones');assert.equal(title.numberOfLines,1);
  assert.ok(title.style.fontSize<=20);assert.ok(230*scale*title.style.fontSize/20<=available+.01);
  assert.ok(f.props().some(p=>p.style?.paddingLeft===56));await f.close();
 }
});
