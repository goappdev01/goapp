import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/landing-qr-fixture.cjs'),n=require('./helpers/unified-note-fixture.cjs');
const plain=x=>JSON.parse(JSON.stringify(x));
const calc=n.load('lib/goCalculator.ts');
test('calculator evaluates arithmetic, precedence, signed groups, decimals and percent without eval',()=>{for(const [text,answer]of [['2+3×4',14],['(2+3)×4',20],['1,5+2,25',3.75],['-(2+3)',-5],['200×10%',20],['0.1+0.2',.3]])assert.equal(calc.calculateGoExpression(text),answer);});
test('calculator rejects malformed operations, code, zero division, overflow and excessive input',()=>{for(const text of ['1÷0','1+','(2','globalThis.alert(1)','2**3','9'.repeat(201),'1e400'])assert.throws(()=>calc.calculateGoExpression(text));});
function device(platform='ios',modules={}){return n.load('lib/goDeviceTools.ts',{'expo':{requireOptionalNativeModule:name=>modules[name]??null,isRunningInExpoGo:()=>true},'react-native':{Platform:{OS:platform}}});}
test('native calculator uses the official generic Android category; absent/failed launcher opens integrated fallback',async()=>{
 const calls=[],api=device('android',{ExpoIntentLauncher:{startActivity:async(...a)=>calls.push(a)}});assert.equal(await api.openNativeGoCalculator(),true);assert.deepEqual(plain(calls),[['android.intent.action.MAIN',{category:'android.intent.category.APP_CALCULATOR'}]]);
 assert.equal(await device('ios').openNativeGoCalculator(),false);assert.equal(await device('android').openNativeGoCalculator(),false);assert.equal(await device('android',{ExpoIntentLauncher:{startActivity:async()=>{throw Error('Missing app');}}}).openNativeGoCalculator(),false);
});
test('missing torch capability never asks for camera, opens a preview or reports an active LED',async()=>{const c=device().createGoTorchController(null);await assert.rejects(c.toggle(),/Expo Go/);assert.equal(c.active,false);await c.stop();assert.equal(c.active,false);});
test('torch reports only acknowledged hardware states and turns off on stop',async()=>{const calls=[],c=device().createGoTorchController({available:async()=>true,setEnabled:async on=>{calls.push(on);return on;}});assert.equal(await c.toggle(),true);assert.equal(c.active,true);assert.equal(await c.toggle(),false);await c.toggle();await c.stop();assert.equal(c.active,false);assert.deepEqual(calls,[true,false,true,false]);});
test('torch rejects denied/unavailable hardware and failed state changes without simulated success',async()=>{for(const port of [{available:async()=>false,setEnabled:async()=>true},{available:async()=>true,setEnabled:async()=>false}]){const c=device().createGoTorchController(port);await assert.rejects(c.toggle());assert.equal(c.active,false);}});
test('torch background stop fences a pending activation and never leaves a late request on',async()=>{let release;const gate=new Promise(r=>release=r),calls=[],c=device().createGoTorchController({available:async()=>true,setEnabled:async on=>{calls.push(on);if(on)await gate;return on;}});const start=c.toggle();await Promise.resolve();await Promise.resolve();const stop=c.stop();release();await Promise.all([start,stop]);assert.equal(c.active,false);assert.equal(calls.at(-1),false);});

const devices=[{width:320,height:568,insets:{top:20,bottom:0,left:0,right:0}},{width:360,height:800,insets:{top:24,bottom:24,left:0,right:0}},{width:375,height:667,insets:{top:20,bottom:0,left:0,right:0}},{width:390,height:844,insets:{top:47,bottom:34,left:0,right:0}},{width:430,height:932,insets:{top:59,bottom:34,left:0,right:0}},{width:768,height:1024,insets:{top:24,bottom:20,left:0,right:0}},{width:1024,height:768,insets:{top:24,bottom:20,left:0,right:0}}];
const painted=(r,size)=>({...r,x:r.x+(r.width-size)/2,y:r.y+(r.height-size)/2,width:size,height:size});
const edge=(a,b)=>Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2)-(a.width+b.width)/2;
for(const d of devices)test(`new direct satellites: ${d.width}×${d.height}, both hands, same diameters, border anchoring and minimal translation`,()=>{
 for(const hand of ['right','left'])for(const preset of ['compacto','estandar','grande'])for(const profile of ['USER','ADMIN','BUSINESS']){
  const f=h.fixture(d,preset,profile,hand),g=f.compactLandingGeometry,prior=h.fixtureLegacy(d,preset,profile,hand),base=prior.compactLandingGeometry,sameScale=f.scale===prior.scale;
  assert.ok(g.fitted,JSON.stringify({d,hand,preset,profile,frame:g.frame}));
  const dx=g.center.x-base.center.x,dy=g.center.y-base.center.y;
  for(const old of base.obstacles.filter(r=>r.key!=='reservations')){const now=g.obstacles.find(r=>r.key===old.key);if(sameScale){assert.ok(Math.abs(now.x-old.x-dx)<.001);assert.ok(Math.abs(now.y-old.y-dy)<.001);assert.equal(now.width,old.width);assert.equal(now.height,old.height);}else{assert.ok(f.scale<prior.scale);assert.equal(now.width,now.key==='GO'?f.ctx.goSize:now.key.startsWith('orbit-')?Math.max(44,f.ctx.orbitBtnSize):Math.max(44,f.ctx.microSz));}}
  for(const [key,a,b]of [['reminder','bell','orbit-0'],['calculator','contacts','orbit-4'],['torch','orbit-2','map'],['espacios','messages','orbit-5']]){
   const r=key==='espacios'?g.espacios:g.directTools.find(n=>n.key===key);assert.ok(r);assert.equal(r.width,f.ctx.fourthLevel.touchSize);
   const visual=painted(r,f.ctx.fourthLevel.visualSize);
   for(const name of [a,b]){const deg=h.load('components/landing/landingResponsiveLayout.ts').LANDING_SATELLITE_DEGREES[name],size=name.startsWith('orbit-')?f.ctx.orbitBtnSize:f.ctx.microSz,node=g.obstacles.find(r=>r.key===name)||{x:g.center.x+(hand==='left'?-1:1)*Math.cos(deg*Math.PI/180)*f.ctx.microR-size/2,y:g.center.y+Math.sin(deg*Math.PI/180)*f.ctx.microR-size/2,width:size,height:size};assert.ok(Math.abs(edge(visual,painted(node,size))-2)<.001,`${key}/${name}`);}
   assert.ok(r.x>=d.insets.left-.001&&r.y>=d.insets.top-.001&&r.x+r.width<=d.width-d.insets.right+.001&&r.y+r.height<=d.height-d.insets.bottom+.001,key+' stays visible');
  }
  assert.equal(!!f.landingEspaciosRect,profile==='ADMIN');
  const actual=[...g.obstacles.filter(r=>!['reservations','reminder','calculator','torch'].includes(r.key)).map(r=>painted(r,r.key==='GO'?f.ctx.goSize:r.key.startsWith('orbit-')?f.ctx.orbitBtnSize:f.ctx.microSz)),...g.directTools.map(r=>painted(r,f.ctx.fourthLevel.visualSize)),...[[f.landingEspaciosRect,'espacios'],[f.landingAdminRect,'admin'],[f.landingShoppingRect,'cart'],[f.supportRect,'help'],[g.anchored.reservations,'reservations']].filter(([r])=>!!r).map(([r,key])=>({...painted(r,f.ctx.fourthLevel.visualSize),key}))];
  const controls=[...g.fixedObstacles,...[f.landingDisplayPanels.commands,f.landingDisplayPanels.region].map(r=>{const box=f.toLandingRootRect(r);return {...box,y:box.y+f.landingOffsetY};}),f.landingNavigationCloseRect];
  for(const a of actual){assert.ok(a.x>=-.001&&a.x+a.width<=d.width+.001&&a.y>=-.001&&a.y+a.height<=d.height-d.insets.bottom+.001,a.key+' in safe surface');
   if(['reminder','calculator','torch','espacios'].includes(a.key)){
    for(const b of actual)if(a!==b)assert.ok(edge(a,b)>=-.001,`${a.key}/${b.key} overlap ${edge(a,b)}`);
    for(const b of controls){const cx=a.x+a.width/2,cy=a.y+a.height/2,dist=Math.hypot(cx-Math.max(b.x,Math.min(cx,b.x+b.width)),cy-Math.max(b.y,Math.min(cy,b.y+b.height)));assert.ok(dist>=a.width/2-.001,a.key+' interferes with panel or float');}
   }
  }
 }
});
test('direct reminder opens the existing editor without making a note; native permissions and data are untouched until action',()=>{
 const open=h.decl('openDirectReminder').initializer;const calls=[],scope={result:null,noteIdentityRef:{current:{ready:true,scope:{userId:'isolated',context:'live:USER'}}},getToday:()=>new Date(2026,11,2),formatISODate:()=> '2026-12-02',formatDayLabel:()=> 'Hoy',showToast:()=>assert.fail('Authorized access'),...Object.fromEntries(['setRemindTitle','setRemindText','setRemindTime','setRemindPreset','setRemindDateISO','setRemindDateLabel','setRemindOpen'].map(key=>[key,value=>calls.push([key,value])]))};vm.runInNewContext(h.transpile('result='+open.getText(h.ast)),scope);scope.result();assert.deepEqual(calls.at(-1),['setRemindOpen',true]);assert.ok(!open.getText(h.ast).includes('save'));
 scope.noteIdentityRef.current.ready=false;scope.showToast=()=>calls.push(['waiting']);scope.result();assert.deepEqual(calls.at(-1),['waiting']);
});
test('new tools retain effective Admin and Spaces gates; reminders/calculator close through the common back action',()=>{
 assert.match(h.decl('landingEspaciosRect').getText(h.ast),/!landingAdminAuthorized/);assert.match(h.decl('landingEspaciosRect').getText(h.ast),/!goView.isAdminView/);assert.match(h.decl('landingEspaciosRect').getText(h.ast),/compactLandingGeometry\.espacios/);
 assert.match(h.decl('closeTopLayer').getText(h.ast),/if \(calculatorOpen\)/);assert.match(h.decl('anyOverlayOpen').getText(h.ast),/calculatorOpen \|\| remindOpen/);
});

test('confirm reminder persists once through the real GO store and reopens with title/content/date; no preliminary note',async()=>{
 const d=await n.diskFixture();try{const day=new Date(Date.now()+86400000),iso=day.toISOString().slice(0,10),identity={ready:true,scope:d.scope},calls=[];
 const reminder=n.load('lib/goTaskReminders.ts',{'@workspace/api-zod':{},'./goLogBridge':{},'./goTaskAccess':d.access});
 const alarm=n.load('lib/goAlarmEntry.ts',{'./goLogStore':d.store,'./goTaskReminders':reminder});
 const scope={...alarm,result:null,Date,reminderSaveLock:{current:false},remindAlertType:'despertador',remindTime:'23:59',remindDateISO:iso,remindDateLabel:'Mañana',remindTitle:'Llamar a Nelson',remindText:'Preparar los documentos',noteIdentityRef:{current:identity},userGoPhone:'',t:k=>k,makeUid:()=> 'isolated-alarm',formatISODate:()=>iso,getToday:()=>day,validNoteDate:d.model.validNoteDate,validNoteTime:d.model.validNoteTime,assertTaskUser:d.access.assertTaskUser,updateGoLog:d.store.updateGoLog,getGoLogSnapshot:d.store.getGoLogSnapshot,refreshNativeTaskReminders:async expected=>d.scheduler.refresh(expected,{requestPermission:true}),describeReminders:()=> 'Programado',recordAlarmReconciliation:async()=>{},Platform:{OS:'ios'},showToast:(...a)=>calls.push(a),...Object.fromEntries(['setRemindSaving','setGoLog','setRemindOpen','setRemindTitle','setRemindText','setRemindTime','setRemindPreset'].map(key=>[key,value=>calls.push([key,value])]))};
 vm.runInNewContext(h.transpile('result='+h.decl('createReminder').initializer.getText(h.ast)),scope);await Promise.all([scope.result(),scope.result()]);const rows=await d.reopen();assert.equal(rows.length,1);assert.equal(rows[0].id,'isolated-alarm');assert.equal(rows[0].notes,'Llamar a Nelson');assert.equal(rows[0].detail,'Preparar los documentos');assert.equal(rows[0].dateISO,iso);assert.equal(rows[0].goAlarmReminder,true);assert.equal(rows[0].ownerUserId,d.scope.userId);assert.ok(calls.some(c=>c[0]==='setRemindOpen'&&c[1]===false));
 }finally{d.close();}
});


test('provider/hardware refusal to turn off never produces a false off indicator',async()=>{
 let refused=false;const c=device().createGoTorchController({available:async()=>true,setEnabled:async on=>on||refused});await c.toggle();refused=true;await assert.rejects(c.toggle());assert.equal(c.active,true);await assert.rejects(c.stop());assert.equal(c.active,true);
});


test('GO IA stays in the existing tool presenter and returns without clearing an unsaved reminder or calculation',()=>{
 const source=h.source;assert.match(source,/calculatorOpen&&goChatOpen\?<GoScreenHost>\{goChatScreen\}/);assert.match(source,/remindOpen&&goChatOpen\?<GoScreenHost>\{goChatScreen\}/);
 assert.match(source,/!calculatorOpen && !remindOpen && goChatScreen/);assert.match(h.decl('closeTopLayer').getText(h.ast),/if\(goChatOpen&&\(calculatorOpen\|\|remindOpen\)\)/);
 assert.match(h.decl('goDirectlyToLanding').getText(h.ast),/setCalculatorOpen\(false\);setRemindOpen\(false\)/);
});
