import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import * as contract from '../lib/solutions/solutionContract.ts';
import * as handoff from '../lib/goModuleHandoff.ts';
import * as commercial from '../lib/solutions/goSolutionCommercial.ts';
import {createSolutionRepository} from '../lib/solutions/solutionRepository.ts';
import {incidentPresentation} from '../components/espacios/incidentPresentation.ts';
const require=createRequire(import.meta.url);
const {React,createRoot,document:dom,evaluate,rn}=require('./helpers/react-lifecycle.cjs');
async function fixture({statusOperation,hand='right'}={}){
 const records=new Map(),data=new Map(),calls={status:[],closed:0,exited:0,ai:[],actions:[],alerts:[],dismiss:0};
 const scope={userId:'owner',organizationId:null,spaceId:'salon',incidentId:'incident',versionId:'hybrid-original'};
 const storage={getItem:async k=>data.get(k)??null,setItem:async(k,v)=>{data.set(k,v);}};
 const repository=createSolutionRepository(storage);let sessionListener,identity='owner',rows=[],logListener,shown=false;
 const native=name=>props=>{const key=React.useId();records.set(key,props);return React.createElement('div',{'data-record':key},typeof props.children==='function'?props.children({pressed:false}):props.children);};
 const natives=Object.fromEntries(['View','Text','TextInput','Modal','ScrollView','KeyboardAvoidingView','Pressable','ActivityIndicator'].map(n=>[n,native(n)]));
 const nativeApi={...rn,...natives,Alert:{alert:(title,message,buttons)=>calls.alerts.push({title,message,buttons})},Linking:{openURL:async()=>{}}};
 const {runGoPressAction}=evaluate('components/ui/goPressAction.ts');
 const {GoPressable}=evaluate('components/ui/GoPressable.tsx',{'react-native':nativeApi,'./goPressAction':{runGoPressAction}});
 const {IncidentSolutionsPanel}=evaluate('components/solutions/IncidentSolutionsPanel.tsx',{
  'react-native':nativeApi,'@react-native-async-storage/async-storage':{__esModule:true,default:storage},'expo-router':{router:{push(){throw Error('Use scoped callback');}}},
  'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'../KeyboardAwareScrollViewCompat':{KeyboardAwareScrollViewCompat:natives.ScrollView},
  '@/hooks/useGoNoteKeyboard':{useGoNoteKeyboard:()=>({visible:shown,dismissing:false,isActive:()=>shown,dismiss:async()=>{calls.dismiss++;shown=false;render();return true;}})},
  '@/lib/centralConsultationDraft':{stageCentralConsultationDraft:(...args)=>calls.ai.push(args)},'@/lib/goModuleHandoff':handoff,
  '@/lib/goLogStore':{readGoLog:async()=>rows,subscribeGoLog:fn=>{logListener=fn;return()=>{};},getGoLogSnapshot:()=>rows},
  '../espacios/SpaceSingleLineText':{SpaceSolutionsHeading:()=>React.createElement(natives.Text,null,'Incidencias / Soluciones')},
  '../espacios/SpaceOrbitWheel':{SpaceOrbitWheel:props=>React.createElement(natives.View,{...props,testID:props.testPrefix})},
  '../notes/GoShoppingNote':{GoShoppingNote:natives.View},'@/lib/shoppingNoteStore':{openShoppingView:async()=>({entry:null}),runShoppingOperation:async()=>{throw Error('No shopping operation expected');}},
  '@/lib/solutions/goSolutionCommercial':commercial,'../ui/GoPressable':{GoPressable},'../ui/GoNavigationHand':{GoNavigationHand:React.createContext(hand)},
  '../espacios/SpaceFloatingNavigation':{SpaceFloatingNavigation:props=>React.createElement(natives.View,{...props,testID:'navigation'})},
  '../espacios/SpaceChoicePicker':{SpaceChoicePicker:native('Picker')},'../espacios/SpaceDateControl':{SpaceDateControl:native('Date')},
  '../espacios/incidentPresentation':{incidentPresentation},'@/lib/authSession':{captureAuthIdentity:async()=>({userId:identity})},
  '@/data/adminAccess':{getAdminAccess:async()=>({allowed:true,userId:identity})},'@/lib/sessionEvents':{onSessionChanged:fn=>{sessionListener=fn;return()=>{};}},
  '@/lib/solutions/solutionRepository':{createSolutionRepository:()=>repository},'@/lib/solutions/solutionContract':contract,
 });
 const container=dom.createElement('div'),root=createRoot(container);let incident={id:'incident',title:'Grieta de prueba',description:'Fixture privado',status:'pendiente',updatedAt:'2026-01-01T00:00:00Z',anchor:{point:{x:1,y:2,z:3},surfaceId:'wall'}};
 const render=()=>root.render(React.createElement(IncidentSolutionsPanel,{scope,incident,
 onStatus:async status=>{calls.status.push(status);if(statusOperation)await statusOperation(status);incident={...incident,status};render();return true;},
 onClose:()=>calls.closed++,onExit:()=>calls.exited++,onGoAi:()=>calls.openedAi=true,onExecuteGo:token=>calls.actions.push(handoff.peekGoModuleRequest('owner',token))}));
 const settle=fn=>React.act(async()=>{await fn?.();for(let i=0;i<35;i++)await Promise.resolve();});
 const nodes=n=>[n,...n.childNodes.flatMap(nodes)],props=()=>nodes(container).map(n=>records.get(n.attributes?.['data-record'])).filter(Boolean);
 const get=id=>{const p=props().find(p=>p.testID===id);assert.ok(p,'Missing '+id);return p;};
 const text=label=>{const p=props().find(p=>p.accessibilityLabel===label);assert.ok(p,'Missing '+label);return p;};
 const button=label=>{const n=nodes(container).find(n=>n.textContent===label&&records.get(n.attributes?.['data-record'])?.accessibilityRole==='button');assert.ok(n,'Missing '+label);return records.get(n.attributes['data-record']);};
 await settle(render);
 const propose=async()=>{await settle(()=>get('solution-orbit').onAction('manual'));await settle(()=>text('Nombre de la solución').onChangeText('Reparar junta'));await settle(()=>text('Propuesta').onChangeText('Inspección y reparación'));await settle(()=>get('solution-save').onPress());return(await repository.load(scope)).proposals[0];};
 return{calls,get,text,button,props,settle,container,repository,scope,propose,
 keyboard:()=>{shown=true;render();},revoke:()=>{identity='other';sessionListener();},
 receipts:value=>{rows=value;logListener();},close:()=>settle(()=>root.unmount())};
}
test('compact proposal stays red until an actual GO is recorded; resolution still requires confirmation',async()=>{
 const f=await fixture(),p=await f.propose();assert.equal(f.calls.status.length,0);
 assert.equal(f.props().some(p=>p.accessibilityLabel==='Presupuesto y fuente (opcional)'),false);
 await f.settle(()=>f.get('solution-card-'+p.id).onPress());await f.settle(()=>f.get('solution-select').onPress());
 assert.equal(f.calls.status.length,0);assert.equal((await f.repository.load(f.scope)).selectedId,p.id);
 await f.settle(()=>f.get('solution-resolve').onPress());assert.equal(f.calls.status.length,0);
 await f.settle(()=>f.calls.alerts.at(-1).buttons[0].onPress());assert.equal(f.calls.status.length,0);
 await f.settle(()=>f.get('solution-resolve').onPress());await f.settle(()=>f.calls.alerts.at(-1).buttons[1].onPress());
 assert.deepEqual(f.calls.status,['resuelta']);assert.match(f.container.textContent,/Solucionada/);await f.close();
});
test('GO context is transferred once without an external execution or unapproved location',async()=>{
 const f=await fixture();await f.propose();await f.settle(()=>f.get('solution-orbit').onAction('execute'));
 const button=f.get('solution-go-open');await f.settle(()=>{button.onPress();button.onPress();});
 assert.equal(f.calls.actions.length,1);const request=f.calls.actions[0];assert.equal(request.problem.title,'Grieta de prueba');
 assert.equal(request.solution.title,'Reparar junta');assert.equal(request.location,undefined);assert.deepEqual(request.selectedAttachments,[]);
 assert.equal(request.origin.incidentId,'incident');assert.equal(f.calls.status.length,0);await f.close();handoff.invalidateGoModuleSession();
});
test('central GO IA receives a draft without copy, paste or an automatic model call',async()=>{
 const f=await fixture();assert.equal(f.calls.ai.length,0);await f.settle(()=>f.get('solution-orbit').onGoAi());
 assert.equal(f.calls.ai.length,1);assert.match(f.calls.ai[0][1],/Grieta de prueba/);assert.equal(f.calls.openedAi,true);await f.close();
});
test('keyboard dismissal keeps the active field and does not close the screen',async()=>{
 const f=await fixture();await f.settle(()=>f.get('solution-orbit').onAction('manual'));
 await f.settle(()=>f.text('Nombre de la solución').onChangeText('Conservar borrador'));await f.settle(f.keyboard);
 assert.ok(f.get('solution-keyboard-done'));await f.settle(()=>f.get('navigation').onBack());
 assert.equal(f.calls.dismiss,1);assert.equal(f.calls.closed,0);assert.equal(f.text('Nombre de la solución').value,'Conservar borrador');await f.close();
});
test('tracking uses canonical records and does not equate opening a channel with delivery',async()=>{
 const f=await fixture();await f.settle(()=>f.receipts([{id:'go',ownerUserId:'owner',intentLabel:'GO',dateISO:'',contactName:'Contacto autorizado',estado:'pendiente',moduleOrigin:{version:1,userId:'owner',source:{module:'spaces',spaceId:'salon',incidentId:'incident',versionId:'hybrid-original'},evidence:'channel_opened'}}]));
 await f.settle(()=>f.get('solution-orbit').onAction('tracking'));assert.match(f.container.textContent,/envío sin confirmar/);assert.match(f.container.textContent,/Fecha por concretar/);
 assert.equal(f.calls.status.length,0);await f.close();
});
test('session change closes panel, clears proposals and invalidates the prepared handoff',async()=>{
 const f=await fixture();await f.propose();await f.settle(f.revoke);assert.equal(f.calls.closed,1);assert.doesNotMatch(f.container.textContent,/Reparar junta/);await f.close();
});
test('safe close does not add confirmation, but an unsaved proposal is protected',async()=>{
 const f=await fixture();await f.settle(()=>f.get('navigation').onExit());assert.equal(f.calls.exited,1);assert.equal(f.calls.alerts.length,0);
 await f.settle(()=>f.get('solution-orbit').onAction('manual'));await f.settle(()=>f.text('Nombre de la solución').onChangeText('Conservar'));
 await f.settle(()=>f.get('navigation').onBack());assert.equal(f.calls.alerts.length,1);await f.settle(()=>f.calls.alerts.at(-1).buttons[0].onPress());
 assert.equal(f.text('Nombre de la solución').value,'Conservar');await f.close();
});

test('resource controls keep their save flow and stay on the free side for either hand',async()=>{
 for(const hand of ['right','left']){
  const f=await fixture({hand});await f.propose();await f.settle(()=>f.get('solution-orbit').onAction('materials'));
  const footer=Object.assign({},...f.get('solution-resources-actions').style);
  assert.equal(footer[hand==='right'?'paddingRight':'paddingLeft'],96);assert.equal(footer[hand==='right'?'paddingLeft':'paddingRight'],16);
  await f.settle(()=>f.get('solution-resource-new').onPress());
  const saveFooter=Object.assign({},...f.get('solution-resource-save').style);assert.equal(saveFooter[hand==='right'?'paddingRight':'paddingLeft'],96);
  await f.settle(()=>f.text('Nombre del recurso').onChangeText('Material comprobado'));
  await f.settle(f.keyboard);
  const done=Object.assign({},...f.get('solution-keyboard-done').style({pressed:false}).flat(Infinity));assert.equal(done[hand==='right'?'marginRight':'marginLeft'],96);
  await f.settle(()=>f.get('solution-keyboard-done').onPress());
  await f.settle(()=>f.button('Guardar recurso').onPress());
  assert.equal((await f.repository.load(f.scope)).proposals[0].resources[0].name,'Material comprobado');
  assert.ok(f.get('solution-orbit'));await f.close();
 }
});

test('resolution is explicit and reopening preserves proposals without starting a fake action',async()=>{
 const f=await fixture();try{await f.propose();await f.settle(()=>f.get('solution-resolve').onPress());
 await f.settle(()=>f.calls.alerts.at(-1).buttons[1].onPress());assert.deepEqual(f.calls.status,['resuelta']);
 await f.settle(()=>f.get('solution-reopen').onPress());assert.deepEqual(f.calls.status,['resuelta']);
 await f.settle(()=>f.calls.alerts.at(-1).buttons[1].onPress());assert.deepEqual(f.calls.status,['resuelta','reabierta']);
 assert.equal((await f.repository.load(f.scope)).proposals.length,1);
 }finally{await f.close();}
});
