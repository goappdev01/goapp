import test from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';
const {React,createRoot,document,evaluate}=lifecycle;
const workflow=evaluate('components/espacios/incidentWorkflow.ts',{'./rooms':{ROOM_LABELS:{salon:'Salón'}}});
const model=evaluate('components/boards/spaceIncidentBoard.ts',{'../espacios/incidentWorkflow':workflow});
const calendar=evaluate('components/espacios/spaceCalendarEvents.ts',{'./rooms':{ROOM_LABELS:{salon:'Salón'}},'./incidentWorkflow':workflow});
const scope={userId:'account-A',organizationId:null};
const copy=value=>JSON.parse(JSON.stringify(value));
function item(id='incident-a',detection='2026-11-01',patch={}){
 return{spaceId:'space-A',spaceName:'Vivienda autorizada',ownerUserId:scope.userId,organizationId:null,revision:0,incident:{
  id,number:1,createdAt:'2026-11-01T09:00:00Z',updatedAt:'2026-11-01T09:00:00Z',detectedOn:detection,
  title:id,description:'Revisar la pared',category:'pared',priority:'alta',status:'pendiente',responsibleId:null,
  plannedFor:null,dueOn:null,resolvedAt:null,history:[{id:'h1',at:'2026-11-01T09:00:00Z',action:'creada',summary:'Registrada'}],
  anchor:{homeId:'go-espacios-demo-home',roomId:'salon',surfaceId:'wall-1',point:{x:1,y:1,z:1},normal:{x:0,y:0,z:1},camera:{position:{x:0,y:0,z:0},yaw:0,pitch:0},modelVersion:'go-espacios-home-v1'},...patch}};
}
function acknowledgement(current,date){
 return{...copy(current),revision:current.revision+1,incident:{...copy(current.incident),plannedFor:date,
  history:[...copy(current.incident.history),{id:`h${current.revision+2}`,at:'2026-11-29T10:00:00Z',action:'plazos',summary:`Actuación: ${date}`} ]}};
}
test('undated pending incidents sort by detection ascending then ID; scheduled and resolved remain distinct',()=>{
 const rows=[item('z','2026-11-02'),item('b'),item('a'),item('scheduled','2026-11-01',{plannedFor:'2026-12-01'}),item('resolved','2026-11-01',{status:'resuelta',resolvedAt:'2026-11-03T10:00:00Z'}),item('actual-resolution','2026-11-01',{resolvedAt:'2026-11-03T10:00:00Z'})];
 assert.deepEqual(Array.from(model.spaceBoardItems(rows,'pending'),r=>r.incident.id),['a','b','z']);
 assert.equal(model.spaceBoardItems(rows,'scheduled').length,1);assert.equal(model.spaceBoardItems(rows,'resolved').length,2);
 assert.equal(rows[0].incident.id,'z');
});
test('foreign accounts, organizations, duplicate IDs and invalid dates fail closed',()=>{
 for(const rows of [[{...item(),ownerUserId:'account-B'}],[{...item(),organizationId:'other-org'}],[item(),item()],[item('a','2026-02-30')]])assert.throws(()=>model.scopedSpaceBoardItems(rows,scope));
 assert.equal(model.scopedSpaceBoardItems([item(),{...item(),spaceId:'space-B'}],scope).length,2);
});
test('schedule acknowledgement preserves identity, immutable detection, anchor, history and real resolution',()=>{
 const before=item(),saved=acknowledgement(before,'2026-12-01');assert.equal(model.acceptSpaceBoardSchedule(before,saved,'2026-12-01',scope),saved);
 for(const change of [r=>r.incident.id='other',r=>r.incident.detectedOn='2026-11-02',r=>r.incident.createdAt='2026-11-02T00:00:00Z',r=>r.incident.anchor.modelVersion='new',r=>r.incident.description='Changed',r=>r.incident.responsibleId='other-user',r=>r.incident.history.shift(),r=>r.incident.resolvedAt='2026-11-29T00:00:00Z',r=>r.revision=0]){const bad=copy(saved);change(bad);assert.throws(()=>model.acceptSpaceBoardSchedule(before,bad,'2026-12-01',scope));}
 assert.throws(()=>model.acceptSpaceBoardSchedule(item('done','2026-11-01',{status:'resuelta'}),saved,'2026-12-01',scope));
});
test('the existing GO calendar projects one stable event; rescheduling replaces its date and unscheduling removes it',()=>{
 const before=item(),first=acknowledgement(before,'2026-12-01'),second=acknowledgement(first,'2026-12-02'),removed=acknowledgement(second,null);
 const project=row=>calendar.spaceCalendarEvents([row.incident],{spaceId:row.incident.anchor.homeId,businessId:null});
 assert.equal(project(before).length,0);assert.equal(project(first).length,1);assert.equal(project(first)[0].id,project(second)[0].id);
 assert.equal(project(second)[0].dateISO,'2026-12-02');assert.equal(project(removed).length,0);assert.equal(model.spaceBoardItems([removed],'pending').length,1);
 assert.equal(project({...second,incident:{...second.incident,status:'resuelta',resolvedAt:'2026-12-03T10:00:00Z'}}).length,0);
 assert.equal(removed.incident.history.length,4);
});
function fixture(rows=[item()]){
 let buttons=[],stored=copy(rows),calls=0,fail=false,delay=null,readOverride=null;
 const flatten=v=>typeof v==='string'||typeof v==='number'?String(v):Array.isArray(v)?v.map(flatten).join(''):v?.props?flatten(v.props.children):'';
 const native=name=>props=>React.createElement('div',{'data-native':name,ref:node=>{if(node)node.nativeProps={name,...props};}},props.children);
 const rn={View:native('view'),Text:native('text'),TouchableOpacity:native('button'),ScrollView:native('scroll'),StyleSheet:{create:x=>x},
  FlatList:({data,renderItem,ListEmptyComponent})=>React.createElement(React.Fragment,null,data.length?data.map(row=>React.createElement(React.Fragment,{key:model.spaceBoardKey(row)},renderItem({item:row}))):ListEmptyComponent)};
 const {BoardSpaceIncidents}=evaluate('components/boards/BoardSpaceIncidents.tsx',{'react-native':rn,'./spaceIncidentBoard':model,'../espacios/incidentWorkflow':workflow,
  '../notes/GoNoteDatePicker':{noteDateLabel:v=>v.split('-').reverse().join('/'),GoNoteDatePicker:({value,onChange,disabled})=>React.createElement(rn.TouchableOpacity,{accessibilityLabel:'Elegir día',disabled,onPress:()=>onChange(value==='2026-12-01'?'2026-12-02':'2026-12-01')},'Elegir día')}});
 const source={read:async s=>readOverride?readOverride(s):copy(stored),schedule:async(s,row,date)=>{calls++;if(delay)await delay;if(fail)throw Error('409');const current=stored.find(r=>model.spaceBoardKey(r)===model.spaceBoardKey(row));assert.equal(current.ownerUserId,s.userId);assert.equal(current.revision,row.revision);const saved=acknowledgement(current,date);stored=stored.map(r=>model.spaceBoardKey(r)===model.spaceBoardKey(row)?saved:r);return copy(saved);}};
 const element=document.createElement('div'),root=createRoot(element);let props={scope,authorized:true,source,onOpenOriginal(){}};
 async function render(patch={}){buttons=[];props={...props,...patch};await React.act(async()=>{root.render(React.createElement(BoardSpaceIncidents,props));await Promise.resolve();});}
 const all=node=>[node,...(node.childNodes||[]).flatMap(all)];
 const find=label=>all(element).findLast(node=>node.nativeProps?.name==='button'&&node.nativeProps.accessibilityLabel===label)?.nativeProps;
 async function press(label){const button=find(label);assert.ok(button,label);assert.notEqual(button.disabled,true);await React.act(async()=>{button.onPress();await Promise.resolve();});}
 return{element,render,press,find,source,calls:()=>calls,stored:()=>stored,fail:v=>{fail=v},delay:v=>{delay=v},overrideRead:v=>{readOverride=v},close:async()=>{await React.act(()=>root.unmount());}};
}
test('unavailable contract shows an explicit unavailable state instead of fake empty data; unauthorized view stays hidden',async()=>{
 const f=fixture();try{await f.render({source:undefined});assert.match(f.element.textContent,/todavía no está disponible/);assert.doesNotMatch(f.element.textContent,/No hay incidencias/);
 await f.render({authorized:false,source:f.source});assert.equal(f.element.textContent,'');assert.equal(f.calls(),0);}finally{await f.close();}
});
test('compact row can schedule, reprogram and unschedule through the injected adapter, without copying a GO task',async()=>{
 const f=fixture();try{await f.render();assert.match(f.element.textContent,/01\/11\/2026/);assert.match(f.element.textContent,/Revisar la pared/);assert.match(f.element.textContent,/Vivienda autorizada · Prioridad alta/);
 await f.press('Programar');await f.press('Elegir día');await f.press('Guardar fecha prevista');assert.equal(f.calls(),1);assert.equal(f.stored()[0].incident.plannedFor,'2026-12-01');
 await f.press('Programadas · 1');await f.press('Reprogramar');await f.press('Elegir día');await f.press('Guardar fecha prevista');assert.equal(f.calls(),2);assert.equal(f.stored()[0].incident.plannedFor,'2026-12-02');
 await f.press('Reprogramar');await f.press('Retirar fecha prevista');assert.equal(f.stored()[0].incident.plannedFor,null);assert.equal(f.stored()[0].incident.history.length,4);
 await f.press('Sin programar · 1');assert.ok(f.find('Programar'));assert.equal(f.stored().length,1);
 }finally{await f.close();}
});
test('cancel has no writes; failed acknowledgement retains selection and never claims success',async()=>{
 const f=fixture();try{await f.render();await f.press('Programar');await f.press('Elegir día');await f.press('Cancelar programación');assert.equal(f.calls(),0);
 await f.press('Programar');await f.press('Elegir día');f.fail(true);await f.press('Guardar fecha prevista');assert.match(f.element.textContent,/No se ha confirmado/);assert.ok(f.find('Cancelar programación'));assert.equal(f.stored()[0].incident.plannedFor,null);
 }finally{await f.close();}
});
test('repeated presses send one pending operation and revocation hides a late response',async()=>{
 const f=fixture();let finish;f.delay(new Promise(resolve=>{finish=resolve}));try{await f.render();await f.press('Programar');await f.press('Elegir día');const button=f.find('Guardar fecha prevista');
 await React.act(async()=>{button.onPress();button.onPress();});assert.equal(f.calls(),1);
 await f.render({authorized:false});await React.act(async()=>{finish();await Promise.resolve();});assert.equal(f.element.textContent,'');
 }finally{await f.close();}
});
test('a late load cannot expose another account; reopening reads the same adapter record',async()=>{
 const f=fixture();let finish;f.overrideRead(()=>new Promise(resolve=>{finish=resolve}));try{await f.render();await f.render({scope:{userId:'account-B',organizationId:null},source:undefined});
 await React.act(async()=>{finish([item()]);await Promise.resolve();});assert.doesNotMatch(f.element.textContent,/Revisar la pared/);
 f.overrideRead(null);await f.render({scope,source:f.source});await f.press('Programar');await f.press('Elegir día');await f.press('Guardar fecha prevista');
 await f.render({source:undefined});await f.render({source:f.source});await f.press('Programadas · 1');assert.ok(f.find('Reprogramar'));assert.equal(f.stored().length,1);
 }finally{await f.close();}
});
