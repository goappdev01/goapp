import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),{fixture,owner}=require('./helpers/mixed-booking-fixture.cjs'),{React,createRoot,document,ts}=h;
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
const home=fs.readFileSync('app/index.tsx','utf8'),ast=ts.createSourceFile('index.tsx',home,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),nodes=[];(function visit(n){nodes.push(n);ts.forEachChild(n,visit);})(ast);
const decl=name=>nodes.find(n=>ts.isVariableDeclaration(n)&&n.name.getText(ast)===name).initializer.getText(ast);
const projection=h.evaluate('data/customerBookingProjection.ts');
const panelPolicy=h.evaluate('components/landing/landingPanels.ts');
function nextVisits(entries){const scope={exports:{},goLog:projection.mergeCustomerBookingEntries([],entries,true),Date,__DEV__:false,getToday:()=>new Date(),formatISODate:d=>d.toISOString().slice(0,10),useMemo:fn=>fn(),goDateTime:g=>new Date(g.dateISO+'T'+g.time+':00'),isUserMode:true,isBusinessMode:false,actionCompletion:{status:()=>undefined},splitLandingAppointments:panelPolicy.splitLandingAppointments};vm.runInNewContext(compile('const nextAppointments='+decl('nextAppointments')+';exports.groups='+decl('nextGroups')),scope);return scope.exports.groups.visit;}
test('one actual persisted reservation reaches Calendar and PRÓXIMA VISITA through the shared hook despite an unrelated company refresh failure',async()=>{
 const f=await fixture(),repo=f.repo();f.failRemote();let model,board,sessionListener,user=owner;
 const api={getAuthenticatedUserId:async()=>user,subscribeBookingUpdates:()=>()=>{}};
 const hook=h.evaluate('hooks/useCustomerBookings.ts',{'@/data/booking':api,'@/data/customerBookingProjection':projection,'@/lib/sessionEvents':{onSessionChanged:fn=>{sessionListener=fn;return()=>{};}},'react-native':{AppState:{addEventListener:()=>({remove(){}})}}});
 const Calendar=h.evaluate('components/booking/DemoCustomerCalendar.tsx',{'react-native':{...h.rn,TouchableOpacity:h.native('TouchableOpacity'),Alert:{alert(){}}},'@/components/AgendaOperativa':{AgendaBoard:p=>{board=p;return null;}},'@/components/ui/GoCalendarViewSelector':{GoCalendarViewSelector:()=>null},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34,left:0,right:0})}}).DemoCustomerCalendar;
 function App(){model=hook.useCustomerBookings(repo,true);return React.createElement(Calendar,{repository:repo,entries:model.entries,refreshError:!!model.error,onPersonal(){}});}
 const root=createRoot(document.createElement('div')),settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<20;i++)await new Promise(setImmediate);});
 try{await settle(()=>root.render(React.createElement(App)));assert.equal(model.entries.length,0);assert.equal(board.goLog.length,0);
 const id=f.local.businessId,item=(await repo.getBookableItems(id))[0],staff=(await repo.getStaff(id))[0],date=(await repo.getAvailableDates(id,[item.id],'2030-01-07',staff.id,7))[0],slot=(await repo.getAllSlots(id,item.id,date,staff.id,[item.id])).find(s=>s.isAvailable);
 const hold=await repo.createHold({businessId:id,bookableItemId:item.id,staffId:staff.id,customerId:owner,startDatetime:slot.startDatetime,endDatetime:slot.endDatetime,unitsReserved:1,peopleCount:1});assert.equal(hold.ok,true);assert.equal(repo.getCustomerEntries().length,0);
 const confirmed=await repo.claimSlot({...hold.booking,status:'CONFIRMED'});assert.equal(confirmed.ok,true);
 const callback=nodes.find(n=>ts.isJsxAttribute(n)&&n.name.getText(ast)==='onBookingConfirmed'&&n.initializer?.expression?.getText(ast).includes('customerBookings.refresh')).initializer.expression;
 const scope={exports:{},demoBookingRepository:repo,customerBookings:model};vm.runInNewContext(compile('exports.confirm='+callback.getText(ast)),scope);await settle(()=>scope.exports.confirm(confirmed.booking));
 assert.match(model.error,/offline|No se pudieron leer tus reservas/);assert.match(root._internalRoot.containerInfo.textContent,/reservas.*guardadas/);assert.equal(model.loading,false);assert.equal(model.entries.length,1);assert.equal(board.goLog.length,1);assert.equal(board.goLog[0],model.entries[0]);
 assert.equal(model.entries[0].bookingId,confirmed.booking.id);assert.equal(model.entries[0].dateISO,date);assert.equal(model.entries[0].time,slot.startDatetime.slice(11,16));assert.equal(model.entries[0].bookingStatus,'confirmada');
 const visits=nextVisits(model.entries);assert.equal(visits.length,1);assert.equal(visits[0].g.id,board.goLog[0].id);assert.equal(visits[0].g.reservationId,board.goLog[0].reservationId);
 for(const row of [{...model.entries[0],bookingStatus:"pendiente"},{...model.entries[0],bookingStatus:"cancelada"},{...model.entries[0],bookingStartsAt:"2001-01-07T10:00:00",dateISO:"2001-01-07"},{...model.entries[0],deleted:true}])assert.equal(nextVisits([row]).length,0);
 await settle(()=>scope.exports.confirm(confirmed.booking));assert.equal(model.entries.length,1);assert.equal(f.local.getSnapshot().bookings.length,1);assert.equal(f.local.getSnapshot().reservations.length,1);
 user='other-account';await settle(()=>sessionListener());assert.equal(model.entries.length,0);assert.equal(board.goLog.length,0);assert.equal(nextVisits(model.entries).length,0);
 }finally{await settle(()=>root.unmount());}
});
