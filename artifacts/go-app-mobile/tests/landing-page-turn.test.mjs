import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{motionFixture}=require('./helpers/page-turn-motion.cjs');
const {React,createRoot,document,evaluate,rn}=require('./helpers/react-lifecycle.cjs');
for(const width of [320,375,390,430,768])for(const direction of [-1,1])test(width+'/'+direction+': the current page follows the finger, the real selected page enters from the opposite edge and settles',()=>{
 const f=motionFixture({width,state:{index:1}});try{const initial=f.turn.snapshot();assert.equal(f.turn.snapshot(),initial);
 f.turn.begin();f.turn.move(direction*50);assert.equal(Math.sign(f.turn.offset.value),direction);assert.equal(f.selected.length,0);
 const following=f.turn.offset.value;f.turn.move(direction*75);assert.ok(Math.abs(f.turn.offset.value)>Math.abs(following));
 f.turn.finish(direction*75);assert.deepEqual(f.selected,[direction<0?2:0]);f.turn.finish(direction*75);assert.equal(f.selected.length,1);
 f.turn.sync();assert.equal(f.turn.offset.value,direction<0?.28:-.28);assert.equal(f.turn.snapshot().active,true);f.runtime.flush();assert.equal(f.turn.offset.value,0);assert.equal(f.turn.snapshot().active,false);
 assert.ok(f.runtime.commands.every(c=>c.useNativeDriver===true&&c.duration<=180));
 }finally{f.close();}
});
test('short, terminated and boundary gestures never select a page or escape the original limits',()=>{
 const f=motionFixture();try{for(const dx of [-5,5,20,60]){f.turn.begin();f.turn.move(dx);f.turn.finish(dx);f.runtime.flush();assert.equal(f.turn.offset.value,0);}assert.deepEqual(f.selected,[]);
 f.turn.begin();f.turn.move(-90);f.turn.cancel();f.turn.finish(-90);assert.equal(f.selected.length,0);assert.equal(f.turn.offset.value,0);
 f.update({total:1});f.turn.begin();f.turn.finish(-90);assert.equal(f.selected.length,0);
 }finally{f.close();}
});
test('rapid alternating turns interrupt from the native position without duplicate selections or late callbacks',()=>{
 const f=motionFixture({state:{index:1}});try{
 f.turn.begin();f.turn.move(-60);f.turn.finish(-60);f.turn.sync();f.turn.offset.setValue(.12);
 f.turn.begin();assert.equal(f.turn.offset.value,.12);f.turn.move(55);assert.ok(f.turn.offset.value>.12);f.turn.finish(55);f.turn.sync();f.runtime.flush();
 assert.deepEqual(f.selected,[2,1]);assert.equal(f.turn.offset.value,0);assert.equal(f.turn.snapshot().active,false);
 }finally{f.close();}
});
test('reduced motion selects immediately without perspective travel, shadow or timing, including a live settings change',()=>{
 const f=motionFixture({reduced:true});try{f.turn.begin();f.turn.move(-70);assert.equal(f.turn.offset.value,0);f.turn.finish(-70);assert.deepEqual(f.selected,[1]);assert.equal(f.runtime.commands.length,0);
 f.turn.setReduced(false);f.turn.begin();f.turn.move(-70);f.turn.setReduced(true);assert.equal(f.turn.offset.value,0);assert.equal(f.turn.snapshot().active,false);f.turn.finish(-70);assert.deepEqual(f.selected,[1,2]);assert.equal(f.runtime.commands.length,0);
 }finally{f.close();}
});
test('data or context replacement and unmount cannot commit stale carousel navigation',()=>{
 for(const patch of [{key:'other-company'},{enabled:false},{total:2},{index:1}]){const f=motionFixture();f.turn.begin();f.turn.move(-80);f.update(patch);f.turn.sync();f.turn.finish(-80);assert.deepEqual(f.selected,[]);f.close();}
 const f=motionFixture();f.turn.begin();f.turn.move(-60);f.turn.dispose();f.turn.finish(-60);f.runtime.flush();assert.equal(f.selected.length,0);
});
test('frame movement updates only the native Animated.Value, without publishing React snapshots for each finger move',()=>{
 const f=motionFixture();let renders=0;f.turn.subscribe(()=>renders++);try{f.turn.begin();renders=0;const snapshot=f.turn.snapshot();for(let x=10;x<=100;x+=2)f.turn.move(-x);assert.equal(renders,0);assert.equal(f.turn.snapshot(),snapshot);}finally{f.close();}
});
test('the actual hook observes reduced-motion changes, keeps a single native layout layer and unsubscribes on unmount',async()=>{
 const f=motionFixture(),handlers=new Set(),props=[];
 const native={...rn,...f.native,Animated:{...f.runtime.Animated,View:p=>{props.push(p);return React.createElement('div',{},p.children);}},AccessibilityInfo:{isReduceMotionEnabled:async()=>false,addEventListener:(_name,fn)=>{handlers.add(fn);return{remove:()=>handlers.delete(fn)};}}};
 const api=evaluate('components/landing/GoPageTurn.tsx',{'react-native':native,'./goPageTurnMotion':f.api});let motion,selected=0;
 function Host(){motion=api.useGoPageTurn({state:()=>({index:selected,total:3,key:'scope',enabled:true}),select:index=>{selected=index;},threshold:20});return React.createElement(api.GoPageTurnFrame,{turn:motion,style:{width:300,padding:12}},'UNCHANGED CARD');}
 const root=createRoot(document.createElement('div'));
 try{await React.act(()=>root.render(React.createElement(Host)));assert.equal(handlers.size,1);assert.equal(motion.snapshot().reduced,false);
 await React.act(()=>{props.at(-1).onLayout({nativeEvent:{layout:{width:300,height:180}}});motion.begin();motion.move(-60);});
 let style=props.at(-1).style;assert.equal(style[0].width,300);assert.equal(style[0].padding,12);assert.ok(style[1].transform.some(x=>x.perspective===900));assert.equal(style[1].shadowOpacity,.14);
 await React.act(()=>handlers.forEach(fn=>fn(true)));assert.equal(motion.snapshot().reduced,true);assert.equal(props.at(-1).style[1],undefined);
 }finally{await React.act(()=>root.unmount());assert.equal(handlers.size,0);f.close();}
});
test('both shared Next modes, Proposed Changes and Confirm actions adopt the same visual component without changing their business handlers',()=>{
 const home=fs.readFileSync('app/index.tsx','utf8'),completion=fs.readFileSync('components/landing/LandingActionCompletion.tsx','utf8');
 assert.equal((home.match(/<GoPageTurnFrame turn={nextPageTurn}/g)??[]).length,2);assert.ok(home.includes('<GoPageTurnFrame turn={changesPageTurn}'));assert.ok(home.includes('nextPanelKind + ":"'));
 assert.ok(completion.includes('<GoPageTurnFrame turn={pageTurn}'));assert.ok(completion.includes('void model.decide(entry,action.status)'));assert.ok(completion.includes('model.setSelected'));assert.ok(!home.includes('nextCardSlideAnim'));
});


test('real Confirm actions follows the native horizontal gesture, renders the next real record and leaves its buttons and vertical scrolling usable',async()=>{
 const f=motionFixture(),surfaces=new Map(),buttons=new Map(),decisions=[];let selected='one',selects=0;
 const box=p=>React.createElement('div',{},p.children);
 const native={...rn,...f.native,Platform:{OS:'ios'},PixelRatio:{getFontScale:()=>1},View:box,Text:box,ScrollView:box,KeyboardAvoidingView:box,TextInput:box,Switch:box,
  Modal:p=>p.visible?box(p):null,TouchableOpacity:p=>{if(p.accessibilityLabel)buttons.set(p.accessibilityLabel,p);return React.createElement('button',{},p.children);},
  PanResponder:require('./helpers/native-pan-responder.cjs').nativePanResponder(),
  Animated:{...f.runtime.Animated,View:p=>{if(p.testID)surfaces.set(p.testID,p);return box(p);}},AccessibilityInfo:{isReduceMotionEnabled:async()=>false,addEventListener:()=>({remove(){}})}};
 const motion=evaluate('components/landing/GoPageTurn.tsx',{'react-native':native,'./goPageTurnMotion':f.api});
 const core=evaluate('lib/goActionCompletion.ts');const ui=evaluate('components/landing/LandingActionCompletion.tsx',{'./GoPageTurn':motion,'react-native':native,'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34,left:0,right:0})},'@/components/ui/GoCloseButton':{GoCloseButton:box},'@/lib/goActionCompletion':core});
 const entries=[{id:'one',notes:'FIRST REAL TEST RECORD',dateISO:'2030-01-01',time:'10:00'},{id:'two',notes:'SECOND REAL TEST RECORD',dateISO:'2030-01-01',time:'11:00'}];
 function Host(){const [id,set]=React.useState('one');selected=id;const model={scope:{userId:'synthetic',context:'live:USER'},doc:{preferences:{defaultDurationMinutes:60,reminderMinutes:1440,pendingAlerts:true},records:{}},unresolved:entries,pending:[],selected:id,setSelected:value=>{selects++;set(value);},decide:(entry,status)=>decisions.push([entry.id,status]),isSaving:()=>false};return React.createElement(ui.LandingActionCompletion,{model,visible:true,frame:{x:18,y:80,width:354,height:450},onPropose(){},onPendingList(){}});}
 const container=document.createElement('div'),root=createRoot(container),{touchStream}=require('./helpers/native-pan-responder.cjs');
 try{await React.act(()=>root.render(React.createElement(Host)));assert.match(container.textContent,/FIRST REAL TEST RECORD/);
 let pan=surfaces.get('action-completion-controls'),s=touchStream({x:200,y:250,historyEnumerable:false});pan.onStartShouldSetResponderCapture(s.event());const move=s.event(-20,1,30);pan.onMoveShouldSetResponderCapture(move);assert.equal(pan.onMoveShouldSetResponder(move),true);
 await React.act(()=>{pan.onResponderGrant(move);pan.onResponderMove(s.event(-75,2,60));});assert.ok(surfaces.get('action-completion-controls').style[1]);
 await React.act(()=>pan.onResponderRelease(s.event(-75,2,10,true)));assert.equal(selected,'two');assert.equal(selects,1);assert.match(container.textContent,/SECOND REAL TEST RECORD/);assert.doesNotMatch(container.textContent,/FIRST REAL TEST RECORD/);
 await React.act(()=>f.runtime.flush());assert.equal(surfaces.get('action-completion-controls').style[1],undefined);
 pan=surfaces.get('action-completion-controls');const vertical=touchStream({x:200,y:250});pan.onStartShouldSetResponderCapture(vertical.event());const up=vertical.event(2,70,30);assert.equal(pan.onMoveShouldSetResponderCapture(up),false);assert.equal(pan.onMoveShouldSetResponder(up),false);
 await React.act(()=>buttons.get('REALIZADO').onPress());assert.deepEqual(decisions,[['two','done']]);assert.equal(selects,1);
 }finally{await React.act(()=>root.unmount());f.close();}
});


test('a delayed initial accessibility read cannot override a newer reduced-motion setting',async()=>{
 const f=motionFixture();let resolveInitial,notify,motion;const initial=new Promise(resolve=>{resolveInitial=resolve;});
 const native={...rn,...f.native,AccessibilityInfo:{isReduceMotionEnabled:()=>initial,addEventListener:(_name,fn)=>{notify=fn;return{remove(){}};}}};
 const ui=evaluate('components/landing/GoPageTurn.tsx',{'react-native':native,'./goPageTurnMotion':f.api});
 function Host(){motion=ui.useGoPageTurn({state:()=>({index:0,total:2,key:'test',enabled:true}),select(){},threshold:20});return null;}
 const root=createRoot(document.createElement('div'));try{await React.act(()=>root.render(React.createElement(Host)));await React.act(()=>notify(true));await React.act(()=>resolveInitial(false));assert.equal(motion.snapshot().reduced,true);}finally{await React.act(()=>root.unmount());f.close();}
});


test('approved outer panel geometry and entry buttons are unchanged relative to desarrollo',()=>{
 const cp=require('node:child_process'),ts=require('typescript');const ref=process.env.GO_PAGE_TURN_BASE_REF||'origin/desarrollo';const current=fs.readFileSync('app/index.tsx','utf8'),previous=cp.execFileSync('git',['show',ref+':artifacts/go-app-mobile/app/index.tsx'],{encoding:'utf8',maxBuffer:10e6});
 const parse=source=>ts.createSourceFile('home.tsx',source,99,true,4),find=(root,predicate)=>{let hit;function walk(n){if(!hit&&predicate(n))hit=n;ts.forEachChild(n,walk);}walk(root);return hit;};
 for(const key of ['pendientes-open-panel','proxima-abs-block']){
  const style=source=>{const ast=parse(source),node=find(ast,n=>ts.isJsxOpeningElement(n)&&n.attributes.properties.some(p=>p.name?.getText(ast)==='key'&&p.initializer?.text===key));assert.ok(node);return node.attributes.properties.find(p=>p.name?.getText(ast)==='style').initializer.getText(ast).replace(/\r\n/g,'\n');};
  assert.equal(style(current),style(previous));
 }
 for(const label of ['Tarjeta próxima cita — mantén para opciones avanzadas','landing-proposal-card']){
  const opening=source=>{const ast=parse(source),node=find(ast,n=>ts.isJsxOpeningElement(n)&&n.attributes.properties.some(p=>['accessibilityLabel','testID'].includes(p.name?.getText(ast))&&p.initializer?.text===label));assert.ok(node);return node.getText(ast).replace(/\r\n/g,'\n');};assert.equal(opening(current),opening(previous));
 }
 for(const file of ['components/landing/landingResponsiveLayout.ts','components/landing/landingLowerArc.ts','components/landing/landingPanelGeometry.ts']){
  if(!fs.existsSync(file))continue;
  assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),cp.execFileSync('git',['show',ref+':artifacts/go-app-mobile/'+file],{encoding:'utf8'}).replace(/\r\n/g,'\n'));
 }
});
