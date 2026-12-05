import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const ts=createRequire(import.meta.url)('typescript');
const source=fs.readFileSync('app/index.tsx','utf8'),ast=ts.createSourceFile('index.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),all=[];
(function visit(n){all.push(n);ts.forEachChild(n,visit);})(ast);
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
const owner='11111111-1111-4111-8111-111111111111';
test('ADMIN sees only its already-authorized owner booking projection; other accounts and contexts stay closed',()=>{
 const call=all.find(n=>ts.isVariableDeclaration(n)&&n.name.getText(ast)==='customerBookings').initializer;
 const gate=call.arguments[1].getText(ast);
 for(const [view,isOwner,loaded,checking,repoOwner,expected]of [['USER',false,false,false,undefined,true],['ADMIN',true,true,false,owner,true],['ADMIN',false,true,false,owner,false],['ADMIN',true,true,true,owner,false],['ADMIN',true,false,false,owner,false],['ADMIN',true,true,false,'foreign',false],['ADMIN',true,true,false,undefined,false],['BUSINESS',true,true,false,owner,false]]){
  const scope={exports:{},goView:{loaded:true,view},adminAccess:{isOwner,checking,userId:owner},ownerDemo:{loaded},demoBookingRepository:repoOwner?{ownerUserId:repoOwner}:undefined};
  vm.runInNewContext(compile('exports.enabled=!!('+gate+')'),scope);assert.equal(scope.exports.enabled,expected,view+' '+repoOwner+' '+isOwner);
 }
});
test('owner calendar uses the persisted repository instead of replacing its records with an inactive empty projection',()=>{
 const calendar=all.find(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='DemoCustomerCalendar');assert.ok(calendar);
 assert.equal(calendar.attributes.properties.find(p=>p.name?.getText(ast)==='entries').initializer.expression.getText(ast),'customerBookings.entries');
 assert.ok(calendar.attributes.properties.some(p=>p.name?.getText(ast)==='repository'&&p.initializer.expression.getText(ast)==='demoBookingRepository'));
 const search=all.find(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='BookingSearchOverlay');assert.ok(search.attributes.properties.some(p=>p.name?.getText(ast)==='openCalendarOnConfirmation'));
});
test('persisted owner confirmation refreshes the same source without tutorial or client/provider duplicate writes',async()=>{
 const callback=all.find(n=>ts.isJsxAttribute(n)&&n.name.getText(ast)==='onBookingConfirmed'&&n.initializer?.expression?.getText(ast).includes('customerBookings.refresh')).initializer.expression;
 for(const view of ['USER','ADMIN']){let reads=0;const scope={exports:{},demoBookingRepository:{ownerUserId:owner},goView:{view},customerBookings:{refresh:async()=>reads++}};vm.runInNewContext(compile('exports.confirm='+callback.getText(ast)),scope);await scope.exports.confirm({id:'saved'});assert.equal(reads,1);}
});
test('a confirmed persisted customer card is eligible for PRÓXIMA VISITA immediately, without a second stored GO',()=>{
 const init=all.find(n=>ts.isVariableDeclaration(n)&&n.name.getText(ast)==='nextAppointments').initializer;
 class Clock extends Date{constructor(...a){super(...(a.length?a:['2030-01-07T08:00:00']));}static now(){return Date.parse('2030-01-07T08:00:00');}}
 const entry={id:'saved-customer-card',type:'GO_BOOKING',kind:'received',customerBooking:true,bookingStatus:'confirmada',estado:'aceptado',dateISO:'2030-01-07',time:'10:00',bookingStartsAt:'2030-01-07T10:00:00'};
 const scope={exports:{},useMemo:fn=>fn(),goLog:[entry],Date:Clock,__DEV__:false,getToday:()=>new Clock(),formatISODate:()=>entry.dateISO,goDateTime:g=>new Clock(g.dateISO+'T'+g.time+':00'),isUserMode:false,isBusinessMode:false,actionCompletion:{status:()=>null}};
 vm.runInNewContext(compile('exports.next='+init.getText(ast)),scope);assert.equal(scope.exports.next.length,1);assert.equal(scope.exports.next[0].g.id,entry.id);
});
