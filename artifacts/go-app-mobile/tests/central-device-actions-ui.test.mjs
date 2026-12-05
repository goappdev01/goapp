import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import { createCentralVoiceDialogue } from '../lib/centralVoiceDialogue.ts';
const ts=createRequire(import.meta.url)('typescript'),tick=()=>new Promise(setImmediate);
function fixture(run,{draft,platform="android",nativeVoice=false,enableDialogue=false,askConsent=async()=>{}}={}){let cursor=0,effects=[],sessionChanged;const draftReads=[];let pendingDraft=draft;const slots=[],provider=[],spoken=[],literalFlags=[],bookingOptions=[];
 const React={createElement:(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)}),useState(value){const index=cursor++;if(!(index in slots))slots[index]=typeof value==='function'?value():value;return[slots[index],next=>slots[index]=typeof next==='function'?next(slots[index]):next];},useRef:value=>React.useState({current:value})[0],useReducer:(fn,value)=>{const[state,set]=React.useState(value);return[state,arg=>set(old=>fn(old,arg))];},useMemo(fn,deps){const index=cursor++,old=slots[index];if(!old||deps.some((value,i)=>value!==old.deps[i]))slots[index]={deps,value:fn()};return slots[index].value;},useEffect(fn,deps){const index=cursor++,old=slots[index];if(!old||deps.some((value,i)=>value!==old.deps[i])){slots[index]={deps};effects.push(()=>{old?.cleanup?.();slots[index].cleanup=fn();});}}};
 const model={speech:{locale:null,rate:1},speechPlayback:{seekable:false,position:0,duration:0},speechMessageIndex:null,ready:true,revision:0,consentReviewed:true,consent:false,voice:true,messages:[],notice:'',speechError:'',subscribe:()=>()=>{},restore:async()=>{},restoreBoardProposal(){},interrupt(){this.revision++;},stopSpeech(){},playLocalResponse:(answer,literal)=>{spoken.push(answer);literalFlags.push(literal);},respond:async(text,options)=>{provider.push(text);bookingOptions.push(options);return{answer:'Provider answer'};}};
 const imports={react:React,'@/lib/centralVoiceDialogue':{createCentralVoiceDialogue},'react-native':{AppState:{addEventListener:()=>({remove(){}})},Text:'Text',View:'View',Platform:{OS:platform}},'@/lib/centralConversationRuntime':{centralConversationFor:()=>model,setCentralSpaceIncidentContext(){},setCentralBoardContext(){}},'@/lib/centralConsent':{requestCentralConsent:askConsent},'./CentralVoiceSettings':{CentralVoiceSettings:'Settings'},'@/lib/centralAssistant':{centralAssistantApi:async()=>({actions:false})},'@/lib/sessionEvents':{onSessionChanged:listener=>{sessionChanged=listener;return()=>{};}},'@/lib/centralConsultationDraft':{takeCentralConsultationDraft:(user,target)=>{draftReads.push({user,target});const next=pendingDraft;pendingDraft=undefined;return next;}},'@/contexts/LanguageContext':{useLanguage:()=>({locale:'es-ES'})},'@/lib/deviceSpeechRecognition':{getDeviceSpeechRecognitionSupport:()=>({available:nativeVoice,message:'Use native GO build'}),createDeviceSpeechRecognition:()=>({abort(){}})},'./BookingAssistantScreen':{BookingAssistantScreen:'Screen'},'@/hooks/useCentralNotice':{useCentralNotice:()=>false},'@expo/vector-icons':{Feather:'Icon'},'@/components/ui/GoAudioPlayer':{GoAudioPlayer:'Player'},'@/lib/centralVoicePreferences':{centralSpeechRates:[.75,1,1.25,1.5]},'@workspace/api-zod':{emptyBookingRequest(){},parseBookingRequest:()=>({})},'@/lib/time':{formatISODate:()=>''},'@/components/ui/GoPressable':{GoPressable:'Button'},'@/lib/centralDemoBookings':{isDemoBookingQuestion:()=>false},'@/components/espacios/spaceNavigationBridge':{spaceNavigationRequest:(_user,text)=>text==='Abrir planos'?{label:'Planos'}:null,executeSpaceNavigation:async()=>{}} };
 const context={exports:{},AbortController,process:{env:{EXPO_PUBLIC_GO_VOICE_DIALOGUE_ENABLED:enableDialogue?'true':'false'}},require:name=>{if(name in imports)return imports[name];throw Error('Unexpected '+name);}};vm.runInNewContext(ts.transpileModule(readFileSync('components/booking-assistant/CentralAssistant.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,context);
 const props={userId:'owner',visible:true,onClose(){},deviceActions:{key:'owner:demo:USER',run}};
 return{props,model,provider,spoken,literalFlags,bookingOptions,draftReads,sessionChanged:()=>sessionChanged?.(),render(){cursor=0;effects=[];const tree=context.exports.CentralAssistant(props);effects.forEach(fn=>fn());return tree;}};
}
test('recognized local GO actions bypass provider and cloud history, with local replay and no old proposal',async()=>{const f=fixture(async()=> 'Nota guardada y comprobada.');f.render();await tick();let tree=f.render();const result=await tree.props.consultation.respond('Apunta una nota privada');assert.equal(result.answer,'Nota guardada y comprobada.');tree=f.render();assert.equal(f.provider.length,0);assert.equal(f.model.messages.length,0);assert.deepEqual(f.spoken,['Nota guardada y comprobada.']);assert.equal(tree.props.consultation.messages[0].text,'Apunta una nota privada');assert.equal(tree.props.consultation.messages[1].id,'device-result');tree.props.consultation.messageAction(tree.props.consultation.messages[1]).props.onPress();assert.equal(f.spoken.length,2);});
test('unrecognized ordinary conversation continues through existing provider path',async()=>{const f=fixture(async()=>null);f.render();await tick();await f.render().props.consultation.respond('Háblame de astronomía');assert.deepEqual(f.provider,['Háblame de astronomía']);assert.equal(f.spoken.length,0);});
for(const cancel of ['interrupt','close','scope'])test('local action signal aborts on '+cancel+' and late result cannot speak or enter the chat',async()=>{let release,signal;const f=fixture((_text,next)=>{signal=next;return new Promise(resolve=>release=resolve);});f.render();await tick();const pending=f.render().props.consultation.respond('Guarda una nota');const outcome=pending.catch(error=>error);assert.equal(signal.aborted,false);
 if(cancel==='interrupt')f.render().props.consultation.onInterrupt();else if(cancel==='close'){f.props.visible=false;f.render();}else{f.props.deviceActions={...f.props.deviceActions,key:'other-scope'};f.render();}
 assert.equal(signal.aborted,true);release('Resultado tardío');assert.match((await outcome).message,/interrumpida/);assert.equal(f.spoken.length,0);assert.equal(f.provider.length,0);assert.equal(f.model.messages.length,0);
});
test('authorized board and space consultation never run device action dispatch',async()=>{for(const context of [{boardId:'board'},{spaceIncidentId:'incident'}]){let actions=0;const f=fixture(async()=>{actions++;return'Saved';});Object.assign(f.props,context);f.render();await tick();await f.render().props.consultation.respond('Guarda una nota');assert.equal(actions,0);assert.deepEqual(f.provider,['Guarda una nota']);}});


test('ordinary booking requests bypass the owner DEMO navigation interceptor and reach the authenticated conversation',async()=>{
 const f=fixture(async()=>null);let opened=0;f.props.demoBookings={repository:{ownerUserId:'owner'},activityEnabled:()=>true,open:()=>opened++};f.render();await tick();
 await f.render().props.consultation.respond('Resérvame mañana a las 10 en esa peluquería');assert.equal(f.provider.length,1);assert.equal(opened,0);
});

test('GO Espacios workspace preserves its navigation and never dispatches unrelated device actions',async()=>{let calls=0;const f=fixture(async()=>{calls++;return'Saved';});f.props.spaceWorkspace=true;f.render();await tick();const answer=await f.render().props.consultation.respond('Abrir planos');assert.equal(calls,0);assert.equal(f.provider.length,0);assert.match(answer.answer,/Planos/);});


test('GO Espacios yes cannot confirm a booking proposal from the general conversation',async()=>{
 const f=fixture(async()=>null);f.props.spaceWorkspace=true;f.model.proposal={id:'prior-booking'};f.render();await tick();
 await f.render().props.consultation.respond('sí');assert.equal(f.bookingOptions.at(-1).bookingActions,false);
});


test('explicit space consultation fills the existing composer without sending or speaking',async()=>{
 const draft={key:42,text:'Propón soluciones para la incidencia seleccionada'};
 const f=fixture(async()=>null,{draft});f.props.spaceWorkspace=true;f.render();await tick();
 const screen=f.render();assert.equal(screen.props.consultation.composerPrefill,draft);
 assert.equal(f.draftReads.length,1);assert.equal(f.draftReads[0].user,'owner');
 assert.equal(f.provider.length,0);assert.equal(f.spoken.length,0);
 f.render();assert.equal(f.draftReads.length,1,'ordinary rerender cannot consume a second draft');
});
test('ordinary, personal and board consultations cannot consume the space draft',async()=>{
 for(const context of [{},{spaceWorkspace:true,boardId:'board'},{spaceWorkspace:true,personal:{key:'personal',run:async()=>''}}]){
  const f=fixture(async()=>null,{draft:{key:42,text:'Private context'}});Object.assign(f.props,context);f.render();await tick();
  assert.equal(f.draftReads.length,0);assert.equal(f.render().props.consultation.composerPrefill,undefined);assert.equal(f.provider.length,0);
 }
});
test('closing or changing identity clears the presented space prefill',async()=>{
 for(const operation of ['close','identity']){
  const f=fixture(async()=>null,{draft:{key:42,text:'Private context'}});f.props.spaceWorkspace=true;f.render();await tick();assert.ok(f.render().props.consultation.composerPrefill);
  if(operation==='close'){f.props.visible=false;f.render();}else f.sessionChanged();
  assert.equal(f.render().props.consultation.composerPrefill,undefined);assert.equal(f.provider.length,0);
 }
});

test('changing account or incident cannot keep the preceding private prefill even before a session event',async()=>{
 for(const change of [{userId:'other'},{spaceWorkspace:false,spaceIncidentId:'other-incident'}]){
  const f=fixture(async()=>null,{draft:{key:42,text:'Private context'}});f.props.spaceWorkspace=true;f.render();await tick();assert.ok(f.render().props.consultation.composerPrefill);
  const priorKey=f.render().props.key;Object.assign(f.props,change);f.render();assert.equal(f.render().props.consultation.composerPrefill,undefined);assert.notEqual(f.render().props.key,priorKey,'native composer input cannot follow another account or incident');assert.equal(f.provider.length,0);
 }
});

test('iPhone without the recognizer uses keyboard dictation while a native build uses the same composer', async () => {
 for (const [platform,nativeVoice,keyboardDictation] of [['ios',false,true],['ios',true,false],['android',false,false]]) {
  const f=fixture(async()=>null,{platform,nativeVoice});
  const {consultation}=f.render().props;
  assert.equal(consultation.keyboardDictation,keyboardDictation);
  assert.equal(consultation.voiceEnabled,nativeVoice);
  assert.equal(consultation.reviewVoiceText,true);
  assert.equal(consultation.voiceOptions.beforeStart,undefined);
 }
});

for (const mode of ['interrupt','context']) {
 test(`first consent is requested on send and a changed ${mode} prevents stale approval`, async () => {
  let approve, consentRequests=0;
  const f=fixture(async()=>null,{platform:'ios',askConsent:(_model,isCurrent)=>new Promise(resolve=>{
   consentRequests++;
   approve=()=>{assert.equal(isCurrent(),false);resolve();};
  })});
  f.model.consentReviewed=false;
  f.render();
  await tick();
  assert.equal(consentRequests,0);
  const consultation=f.render().props.consultation;
  const outcome=consultation.respond('Texto revisado').catch(error=>error);
  await tick();
  assert.equal(consentRequests,1);
  assert.deepEqual(f.provider,[]);
  if (mode==='interrupt') consultation.onInterrupt();
  else { f.props.spaceWorkspace=true; f.render(); }
  approve();
  assert.match((await outcome).message,/interrumpida/);
  assert.deepEqual(f.provider,[]);
 });
}

test('hands-free is offered only for the enabled native general assistant', () => {
 for (const [nativeVoice,enableDialogue,spaceWorkspace,expected] of [
  [true,true,false,true],[true,false,false,false],[false,true,false,false],[true,true,true,false],
 ]) {
  const f=fixture(async()=>null,{platform:'ios',nativeVoice,enableDialogue});
  f.props.spaceWorkspace=spaceWorkspace;
  assert.equal(!!f.render().props.consultation.voiceDialogue,expected);
 }
});

test('a literal communication reads its full source on device and never forwards it or saves it in chat history',async()=>{
 const literal='Exacto: **con asteriscos**\n[texto](https://example.invalid)';
 const f=fixture(async()=>({answer:'Lectura literal\n'+literal,speech:literal,plain:true}));
 f.render();await tick();
 await f.render().props.consultation.respond('Lee el mensaje');
 const view=f.render().props.consultation;
 assert.equal(view.messages[1].plain,true);
 assert.equal(view.messages[1].text,'Lectura literal\n'+literal);
 view.messageAction(view.messages[1]).props.onPress();
 assert.deepEqual(f.spoken,[literal,literal]);
 assert.deepEqual(f.literalFlags,[true,true]);
 assert.equal(f.provider.length,0);
 assert.equal(f.model.messages.length,0);
});
