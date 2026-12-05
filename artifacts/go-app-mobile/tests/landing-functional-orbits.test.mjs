import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const {source,ast,nodes,decl,transpile,load,fixtureLegacy:fixture,devices}=require('./helpers/landing-qr-fixture.cjs');
const purpose=load('components/landing/landingOrbitPurpose.ts');
const plain=x=>JSON.parse(JSON.stringify(x));
const base=execFileSync('git',['show','32b53a1e8648d5b91e66396e5ad329accf2542bd:artifacts/go-app-mobile/app/index.tsx'],{encoding:'utf8',maxBuffer:8*1024*1024});
const old=ts.createSourceFile('baseline.tsx',base,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),oldNodes=[];function visit(n){oldNodes.push(n);ts.forEachChild(n,visit);}visit(old);
// GO IA CENTRAL added authorized contextual booking props after the original
// orbital layout approval. Preserve that released contract as well as geometry.
const bookingBase=execFileSync('git',['show','a159b3a0f05d71c3119c57a5740305f4dd2aa18c:artifacts/go-app-mobile/app/index.tsx'],{encoding:'utf8',maxBuffer:8*1024*1024});
const bookingAst=ts.createSourceFile('booking-baseline.tsx',bookingBase,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),bookingNodes=[];function visitBooking(n){bookingNodes.push(n);ts.forEachChild(n,visitBooking);}visitBooking(bookingAst);
const val=(node,key,tree=ast)=>node.properties.find(p=>p.name?.getText(tree)===key)?.initializer;
const jsx=(id)=>nodes.find(n=>(ts.isJsxSelfClosingElement(n)||ts.isJsxOpeningElement(n))&&n.attributes.properties.some(p=>p.name?.getText(ast)==='testID'&&p.initializer?.text===id));
const attr=(node,key)=>node.attributes.properties.find(p=>p.name?.getText(ast)===key)?.initializer;
const definition=nodes.find(n=>ts.isObjectLiteralExpression(n)&&val(n,'key')?.text==='calendar'&&val(n,'onPress'));

test('black internal management and smaller white special access use one permanent semantic contract',()=>{
 for(const key of ['mas','settings','bell','list','map','calendar','messages','contacts'])assert.equal(purpose.landingOrbitPurpose(key),'internal');
 for(const key of ['shopping-cart','reservations','espacios','admin','help'])assert.equal(purpose.landingOrbitPurpose(key),'special');
 assert.equal(purpose.landingOrbitPurpose('viaje'),null);assert.equal(purpose.LANDING_INTERNAL_ORBIT_BACKGROUND,'#080810');assert.equal(purpose.LANDING_SPECIAL_ORBIT_GRADIENT[0],'#FFFFFF');
 for(const id of ['landing-reservations-shortcut','landing-help-button']){const node=jsx(id);assert.equal(node.tagName.getText(ast),'LandingSpecialShortcut');assert.match(attr(node,'visualSize').getText(ast),/fourthLevel.visualSize/);}
 const white=fs.readFileSync('components/landing/LandingSpecialShortcut.tsx','utf8');assert.match(white,/<LandingFourthLevelShortcut/);const shell=fs.readFileSync('components/landing/LandingFourthLevelShortcut.tsx','utf8');assert.match(shell,/GoPressable/);assert.match(shell,/LANDING_SPECIAL_ORBIT_GRADIENT/);
});
test('unfinished business setup keeps internal orbit labels white; contextual dimming remains independent',()=>{
 const statements=['targetOpacity','animatedOpacity','finalOpacity'].map(name=>'const '+decl(name).getText(ast)+';').join('\n');
 for(const configured of [false,true])for(const key of purpose.LANDING_INTERNAL_ORBITS){
  const opacity=vm.runInNewContext(transpile(statements+'\nresult=finalOpacity;'),{
   result:null,empresaConfigurada:configured,isBusinessMode:true,s:{key},isOrigin:false,isDimmed:false,
   satCtxAnim:{interpolate:({outputRange})=>outputRange[1]},
   Animated:{multiply(){throw Error('Setup must not attenuate the approved labels');}},
  });
  assert.equal(opacity,1,`${key}, configured=${configured}`);
 }
 for(const [isOrigin,isDimmed,expected] of [[true,false,0.25],[false,true,0]]){
  const opacity=vm.runInNewContext(transpile(statements+'\nresult=finalOpacity;'),{
   result:null,isOrigin,isDimmed,satCtxAnim:{interpolate:({outputRange})=>outputRange[1]},
  });assert.equal(opacity,expected,'existing context transitions are preserved');
 }
 const map=nodes.find(n=>ts.isCallExpression(n)&&n.expression.getText(ast)==='visibleSatellites.map');
 assert.ok(map,'actual internal orbit renderer');
 const labels=nodes.filter(n=>ts.isJsxElement(n)&&n.pos>=map.pos&&n.end<=map.end&&n.openingElement.tagName.getText(ast)==='Text'&&n.children.some(c=>ts.isJsxExpression(c)&&c.expression?.getText(ast).includes('displayLabel')));
 assert.equal(labels.length,3,'Contact, Calendar and remaining internal orbits');
 for(const label of labels){const style=attr(label.openingElement,'style').expression;assert.equal(val(style,'color').whenFalse.text,'#ffffff');}
 assert.match(map.getText(ast),/opacity: finalOpacity/);
});
test('Calendar satellite reuses the original contextual GO date/time flow when a contact is selected',()=>{
 assert.equal(val(definition,'deg').getText(ast),'22.5');assert.equal(val(definition,'label').getText(ast),"t('orbit_calendar')");
 const calls=[];let flowOptions=null;let calendarVisible=false;let contactName='Contacto de prueba';let phone='+34600000000';
 const draft={type:'Comida',contactName,phone,date:'HOY',dateISO:'2026-12-05',time:'',duration:''};
 const handleCalFlowSave=vm.runInNewContext(transpile('result='+decl('_handleCalFlowSave').initializer.getText(ast)),{
  result:null,qdFlowActiveRef:{current:false},fieldSelectorKind:'GO_INTERNO',
  setDate:value=>{draft.date=value;},setDateISO:value=>{draft.dateISO=value;},setTime:value=>{draft.time=value;},setDuration:value=>{draft.duration=value;},
  setCalQuickCreateOpen(){},calendarTaskContextRef:{current:null},setCalOpen:value=>{calendarVisible=value;calls.push(['calendar',value]);},
 });
 const openCal=vm.runInNewContext(transpile('result='+decl('openCal').initializer.getText(ast)),{
  result:null,Haptics:{selectionAsync(){calls.push(['haptic']);}},setCalOpen:value=>{calendarVisible=value;calls.push(['calendar',value]);},
  contactName,phone,date:'MIÉRCOLES 9',dateISO:'2026-12-09',time:'18:30',duration:'60',
  calFlow:{open:options=>{flowOptions=options;calls.push(['flow',options.startAt]);}},
  formatISODate:()=> '2026-12-05',getToday:()=>new Date('2026-12-05T12:00:00'),
  isGoDateTimePast:()=>false,t:key=>key,_handleCalFlowSave:handleCalFlowSave,
 });
 const cb=vm.runInNewContext(transpile('result='+val(definition,'onPress').getText(ast)),{
  result:null,Haptics:{selectionAsync(){calls.push(['haptic']);}},setOtrosOpen:value=>calls.push(['other',value]),openCal,
 });
 cb();
 assert.deepEqual(calls.map(call=>call[0]),['haptic','other','haptic','calendar','flow']);
 assert.equal(calendarVisible,true);assert.ok(flowOptions,'GO with a selected contact opens the original date/time flow');
 assert.equal(flowOptions.startAt,'date');assert.equal(flowOptions.initialDateISO,'2026-12-09');assert.equal(flowOptions.initialDateDraft,'MIÉRCOLES 9');
 assert.equal(flowOptions.initialTime,'18:30');assert.equal(flowOptions.initialDuration,'60');
 assert.equal(typeof flowOptions.validate,'function');assert.equal(typeof flowOptions.onSave,'function');assert.equal(typeof flowOptions.onCancel,'function');
 flowOptions.onCancel();assert.equal(calendarVisible,false,'cancel closes the selector without changing the GO draft');
 assert.deepEqual(draft,{type:'Comida',contactName:'Contacto de prueba',phone:'+34600000000',date:'HOY',dateISO:'2026-12-05',time:'',duration:''});
 openCal();flowOptions.onSave({dateDraft:'MIÉRCOLES 9',dateISO:'2026-12-09',time:'19:00',duration:'60'});
 assert.deepEqual(draft,{type:'Comida',contactName:'Contacto de prueba',phone:'+34600000000',date:'MIÉRCOLES 9',dateISO:'2026-12-09',time:'19:00',duration:'60'});
 assert.equal(calendarVisible,false);assert.equal(flowOptions.onSave,handleCalFlowSave,'confirmation returns to the existing GO draft handler instead of persisting a separate item');

 // Outside a composed GO, the same handler retains normal navigation to the general calendar.
 flowOptions=null;calendarVisible=false;calls.length=0;contactName='';phone='';
 const generalOpenCal=vm.runInNewContext(transpile('result='+decl('openCal').initializer.getText(ast)),{
  result:null,Haptics:{selectionAsync(){}},setCalOpen:value=>{calendarVisible=value;},contactName,phone,
  calFlow:{open(){throw Error('No contextual schedule flow without a selected contact');}},
 });
 const generalCb=vm.runInNewContext(transpile('result='+val(definition,'onPress').getText(ast)),{
  result:null,Haptics:{selectionAsync(){}},setOtrosOpen(){},openCal:generalOpenCal,
 });
 generalCb();assert.equal(calendarVisible,true);assert.equal(flowOptions,null);
 const t=load('i18n/translations.ts').translations;assert.equal(t.es.orbit_calendar,'CALENDARIO');assert.equal(t.en.orbit_calendar,'CALENDAR');assert.equal(t.es.orbit_date,'RESERVAS');
});
test('white Reservations invokes the existing booking engine directly, without opening Calendar or writing data',()=>{
 const calls=[],scope={result:null,Haptics:{impactAsync:async()=>{},ImpactFeedbackStyle:{Medium:'medium'}},setBookingInitialDateISO:v=>calls.push(['date',v]),setShowBookingFromCal:v=>calls.push(['booking',v])};
 const open=vm.runInNewContext(transpile('result='+decl('openCalendarReservation').initializer.getText(ast)),scope);
 const shortcut=jsx('landing-reservations-shortcut'),fn=vm.runInNewContext(transpile('result='+attr(shortcut,'onPress').expression.getText(ast)),{result:null,setOtrosOpen(){},openCalendarReservation:open});fn();assert.deepEqual(calls,[['date',null],['booking',true]]);
 const booking=nodes.filter(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='BookingSearchOverlay'&&n.getText(ast).includes('visible={showBookingFromCal'));assert.equal(booking.length,1);
 for(let parent=booking[0].parent;parent;parent=parent.parent)assert.ok(!(ts.isJsxElement(parent)&&parent.openingElement.tagName.getText(ast)==='Modal'),'Booking source is mounted outside the closed Calendar modal');
 const prior=bookingNodes.find(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(bookingAst)==='BookingSearchOverlay'&&n.getText(bookingAst).includes('visible={showBookingFromCal'));
 const stableProps=(node,tree)=>node.attributes.properties
  .filter(prop=>!ts.isJsxAttribute(prop)||!['openCalendarOnConfirmation','onBookingConfirmed'].includes(prop.name.getText(tree)))
  .map(prop=>prop.getText(tree).replace(/\s+/g,''));
 assert.deepEqual(stableProps(booking[0],ast),stableProps(prior,bookingAst),'preserve permissions, repository, return and cancellation props');
 assert.ok(booking[0].attributes.properties.some(prop=>ts.isJsxAttribute(prop)&&prop.name.getText(ast)==='openCalendarOnConfirmation'&&!prop.initializer),'confirmed reservations reuse the calendar transition');
 assert.match(attr(booking[0],'onBookingConfirmed').getText(ast),/if \(demoBookingRepository\) \{ await customerBookings\.refresh\(\); return; \}/);
 assert.match(decl('anyOverlayOpen').getText(ast),/showBookingFromCal/);
});
test('Help keeps the current support action; Admin and Espacios keep exactly their effective authorization predicates',()=>{
 const help=jsx('landing-help-button');assert.equal(attr(help,'onPress').expression.getText(ast),'toggleLandingHelp');let open=false;
 const fn=vm.runInNewContext(transpile('result='+decl('toggleLandingHelp').initializer.getText(ast)),{result:null,setSupportMode:apply=>{open=apply(open);}});fn();assert.equal(open,true);fn();assert.equal(open,false);
 for(const name of ['landingAdminAuthorized','handleOpenAdmin','handleSelectOwnerView','goSize','orbitRadius','orbitBtnSize','microSz','microR','INTENTS']){
  const current=decl(name)||nodes.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name),prior=oldNodes.find(n=>ts.isVariableDeclaration(n)&&n.name.getText(old)===name||ts.isFunctionDeclaration(n)&&n.name?.text===name);assert.ok(current&&prior,name);assert.equal(current.getText(ast).replace(/\s+/g,''),prior.getText(old).replace(/\s+/g,''),name+' remains intact');
 }
});
test('usual iPhones preserve every main diameter and internal angular distance, move the whole group only and occupy the lowest safe position',()=>{
 for(const device of devices.filter(d=>d.width<d.height))for(const preset of ['compacto','estandar','grande'])for(const hand of ['right','left']){
  const f=fixture(device,preset,'ADMIN',hand),g=f.compactLandingGeometry;
  assert.ok(g.fitted);for(const n of g.obstacles){if(n.key.startsWith('orbit-'))assert.equal(n.width,Math.max(44,f.ctx.orbitBtnSize));if(n.key==='GO')assert.equal(n.width,f.ctx.goSize);if(purpose.landingOrbitPurpose(n.key)==='internal')assert.equal(n.width,Math.max(44,f.ctx.microSz));}
  assert.equal(g.reservations.width,Math.max(44,Math.round(f.ctx.microSz*.88)));assert.equal(g.help.width,g.reservations.width);
  assert.ok(g.frame.y+g.frame.height<=device.height-device.insets.bottom+.001);assert.ok(Math.abs(g.frame.y+g.frame.height-g.bounds.bottom)<.001 || g.fixedObstacles.length);
  const calendar=g.obstacles.find(n=>n.key==='calendar');assert.ok(Math.abs(Math.hypot(calendar.x+calendar.width/2-g.center.x,calendar.y+calendar.height/2-g.center.y)-f.ctx.microR)<.001);
 }
});

test('all visible exterior shortcuts remain clear of the actual information rows on narrow iPhones',()=>{
 const overlap=(a,b)=>a.x<b.x+b.width+.001&&a.x+a.width+.001>b.x&&a.y<b.y+b.height+.001&&a.y+a.height+.001>b.y;
 for(const d of devices.filter(d=>d.width<d.height))for(const hand of ['right','left'])for(const preset of ['compacto','estandar','grande']){
  const f=fixture(d,preset,'ADMIN',hand);const content=[f.landingDisplayPanels.commands,f.landingDisplayPanels.region].map(r=>{const t=f.toLandingRootRect(r);return{...t,y:t.y+f.landingOffsetY};});
  for(const orbit of [f.landingAdminRect,f.landingEspaciosRect,f.landingShoppingRect,f.supportRect].filter(Boolean))for(const panel of content)assert.equal(overlap(orbit,panel),false,JSON.stringify({d,hand,preset,orbit,panel}));
 }
});


test('final Help and Reservations border anchoring preserves the published center, all other spheres and shared routes',()=>{
 const legacySource=execFileSync('git',['show','ea7be14319eed7a33b43e1a365b53e7087c09c4c:artifacts/go-app-mobile/components/landing/landingLowerArc.ts'],{encoding:'utf8'});
 const legacy={};new Function('exports','require',transpile(legacySource))(legacy,()=>load('components/landing/landingEspaciosPlacement.ts'));
 for(const d of devices)for(const preset of ['compacto','estandar','grande'])for(const hand of ['right','left','center'])for(const profile of ['USER','ADMIN','BUSINESS']){
  const overrides={landingAlignment:hand},before=fixture(d,preset,profile,hand==='left'?'left':'right',{...overrides,compactLandingOrbit:input=>{const g=legacy.compactLandingOrbit(input);return {...g,anchored:{help:g.help,reservations:g.reservations}};}}),after=fixture(d,preset,profile,hand==='left'?'left':'right',overrides);
  assert.deepEqual(plain(after.compactLandingGeometry.center),plain(before.compactLandingGeometry.center));
  assert.deepEqual(plain(after.compactLandingGeometry.obstacles),plain(before.compactLandingGeometry.obstacles));
  for(const name of ['landingSocialSlotRect','landingEspaciosRect','landingShoppingRect','landingNavigationCloseRect','landingActionsRootRect'])assert.deepEqual(plain(after[name]),plain(before[name]),name+' does not move');
 }
});

test('Reservations has text only with a larger centered label; Calendar retains its existing icon',()=>{
 const reservations=jsx('landing-reservations-shortcut');assert.equal(attr(reservations,'icon'),undefined);assert.match(attr(reservations,'left').getText(ast),/anchored\.reservations\.x/);assert.match(decl('supportRect').getText(ast),/anchored\.help/);
 assert.equal(val(definition,'icon').getText(ast),'"calendar"');
 const white=ts.createSourceFile('white.tsx',fs.readFileSync('components/landing/LandingSpecialShortcut.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),all=[];
 const walk=n=>{all.push(n);ts.forEachChild(n,walk);};walk(white);
 const conditional=all.find(n=>ts.isConditionalExpression(n)&&n.condition.getText(white)==='icon'&&n.whenFalse.getText(white)==='.21');
 assert.ok(conditional);assert.ok(Number(conditional.whenFalse.getText(white))>Number(conditional.whenTrue.getText(white)));
 assert.match(white.text,/icon && <Feather/);assert.match(white.text,/alignItems:"center",justifyContent:"center"/);assert.match(white.text,/textAlign:"center"/);
});
