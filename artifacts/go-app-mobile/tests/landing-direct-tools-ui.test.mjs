import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),{React}=h;
const settle=async fn=>React.act(async()=>{await fn?.();for(let i=0;i<12;i++)await Promise.resolve();});
function surface(){const hosts=new Map(),host=name=>({children,...props})=>{if(props.testID||props.accessibilityLabel)hosts.set(props.testID||props.accessibilityLabel,{...props,children});return React.createElement('div',null,children);};const rn={...h.rn,View:host('View'),Text:host('Text'),TextInput:host('Input'),Pressable:host('Pressable')};return{hosts,rn};}
async function calculatorFixture({ native = true, haptics = true, user = "admin" } = {}) {
 const s=surface(),api=h.evaluate('lib/goCalculator.ts',{}, { Error }),parser=h.evaluate('lib/goCalculatorRequest.ts',{}, { Error });
 const container=h.document.createElement('div'),root=h.createRoot(container),calls=[],sessions=new Set();
 const input=s.rn.TextInput;
 s.rn.TextInput=props=>{React.useImperativeHandle(props.ref,()=>({focus:()=>calls.push("focus")}));return input(props);};
 s.rn.Keyboard={dismiss:()=>calls.push("dismiss"),isVisible:()=>false};
 s.rn.AccessibilityInfo={announceForAccessibility:value=>calls.push(value)};
 let receive, access={allowed:true,userId:user},props={visible:true,handedness:"right",voiceUserId:user};
 const voice={status:"idle",error:"",transcript:"",abort:()=>calls.push("abort"),stop:async()=>calls.push("stop")};
 const C=h.evaluate('components/landing/GoCalculator.tsx',{
  'react-native':s.rn,
  '@/components/ui/GoPressable':{GoPressable:s.rn.Pressable},
  '@/components/ui/GoNavigationFloating':{GoNavigationFloating:props=>s.rn.View({...props,testID:"calculator-floating"})},
  '@/components/ui/GoCloseButton':{GoCloseButton:s.rn.Pressable},
  '@/components/ai/GoAiIdentity':{GoAiIdentity:props=>s.rn.View({...props,testID:"official-go-identity"})},
  '@/contexts/LanguageContext':{useLanguage:()=>({locale:"es-ES"})},
  '@/contexts/GoNotificationContext':{useGoNotification:()=>({deviceHaptics:haptics})},
  '@/data/adminAccess':{getAdminAccess:async()=>access},
  '@/hooks/useBookingVoice':{useBookingVoice:(cb,options)=>{
   receive=cb;
   voice.start=async()=>{calls.push("start");assert.equal(options.localRecognition.mode,"native");try{await options.beforeStart();calls.push("capture");}catch{calls.push("denied");}};
   return voice;
  }},
  '@/lib/deviceSpeechRecognition':{createDeviceSpeechRecognition:locale=>({locale,mode:"native"}),getDeviceSpeechRecognitionSupport:()=>({available:native,reason:native?"available":"expo-go"})},
  '@/lib/goAiVisualState':{assistantActivity:({voice})=>voice},
  '@/lib/goCalculator':api,'@/lib/goCalculatorRequest':parser,
  '@/lib/sessionEvents':{onSessionChanged:cb=>{sessions.add(cb);return()=>sessions.delete(cb);}},
  '@/utils/goHaptics':{hapticToggle:()=>calls.push("haptic")},
 }, { Error }).GoCalculator;
 const render=async next=>{props={...props,...next};await settle(()=>root.render(React.createElement(C,{
   ...props,onOpenAi:()=>calls.push("general-ai"),onClose:()=>calls.push("close"),
 })));};
 await render({});
 return {...s,container,calls,render,voice,sessions,setAccess:next=>{access=next;},
  tap:id=>settle(()=>s.hosts.get(id).onPress()),key:key=>settle(()=>s.hosts.get("go-calculator-key-"+key).onPress()),
  edit:value=>settle(()=>s.hosts.get("go-calculator-expression").onChangeText(value)),
  emit:text=>settle(()=>receive(text)),value:()=>s.hosts.get("go-calculator-expression").value,
  close:()=>settle(()=>root.unmount())};
}

test("keypad calculates, continues with a result, and mirrors only its lower erase and navigation",async()=>{
 const ui=await calculatorFixture();
 try{
  for(const key of ["2","+","3","="])await ui.key(key);assert.equal(ui.value(),"5");
  for(const key of ["×","2","="])await ui.key(key);assert.equal(ui.value(),"10");
  await ui.key("7");await ui.key(",");await ui.key("5");assert.equal(ui.value(),"7,5");
  await ui.key("⌫");assert.equal(ui.value(),"7,");await ui.key("AC");assert.equal(ui.value(),"");
  assert.equal(ui.calls.filter(call=>call==="haptic").length,12);
  for(const hand of ["right","left"]){await ui.render({handedness:hand});
   assert.equal(ui.hosts.get("calculator-floating").handedness,hand);
   assert.equal(ui.hosts.get("go-calculator-erase-row").style.at(-1).justifyContent,hand==="right"?"flex-end":"flex-start");
   assert.equal(ui.hosts.get("go-calculator-row-4").children[1].key,"0");
   assert.ok(ui.hosts.get("official-go-identity"));
  }
  await ui.edit("1÷0");await ui.key("=");assert.match(ui.container.textContent,/dividir entre cero/);
  await ui.tap("go-calculator-close");assert.ok(ui.calls.includes("close"));
 }finally{await ui.close();}
});

test("GO uses the authorized local voice final text in the display and asks before choosing an ambiguous operation",async()=>{
 const ui=await calculatorFixture();
 try{
  await ui.tap("go-calculator-ai");assert.ok(ui.calls.includes("capture"));
  await ui.emit("¿Cuánto es el 21 % de 350 euros?");assert.equal(ui.value(),"73,5");
  await ui.tap("go-calculator-ai");await ui.emit("divide 250 y 6");assert.equal(ui.value(),"73,5");
  assert.match(ui.container.textContent,/Qué operación quieres calcular/);
  await ui.tap("Calcular (250)÷(6)");assert.equal(ui.value(),"41,6666666667");
  await settle(()=>ui.hosts.get("go-calculator-ai").onLongPress());assert.ok(ui.calls.includes("general-ai"));
 }finally{await ui.close();}
});

test("Expo Go gives the manual alternative, no keyboard haptics when disabled, and role or session changes reject late speech",async()=>{
 const expo=await calculatorFixture({native:false,haptics:false});
 try{
  await expo.tap("go-calculator-ai");assert.ok(expo.calls.includes("focus"));assert.ok(!expo.calls.includes("start"));
  assert.match(expo.container.textContent,/dictado del teclado/);
  await expo.edit("Suma 125, 87 y 43");await expo.key("=");assert.equal(expo.value(),"255");
  assert.ok(!expo.calls.includes("haptic"));
 }finally{await expo.close();}
 const voice=await calculatorFixture();
 try{
  voice.setAccess({allowed:false,userId:"admin"});await voice.tap("go-calculator-ai");
  assert.ok(!voice.calls.includes("capture"));assert.ok(voice.calls.includes("denied"));
  voice.setAccess({allowed:true,userId:"admin"});await voice.tap("go-calculator-ai");
  const count=voice.calls.filter(call=>call==="capture").length;
  for(const callback of voice.sessions)await settle(callback);
  await voice.emit("divide 250 entre 6");assert.equal(voice.value(),"");
  await voice.render({voiceUserId:null});await voice.tap("go-calculator-ai");
  assert.equal(voice.calls.filter(call=>call==="capture").length,count);
  assert.ok(voice.calls.includes("general-ai"));
 }finally{await voice.close();}
});
async function reminderFixture(prepare){const s=surface(),container=h.document.createElement('div'),root=h.createRoot(container),calls=[];let receive,draft={title:'',content:'',dateISO:'2026-12-03',time:''},props={visible:true,identity:'A'};
 const voice={status:'idle',error:'',transcript:'',abort:()=>calls.push('abort'),start:async()=>calls.push('start'),stop:async()=>calls.push('stop')};
 const C=h.evaluate('components/landing/GoReminderFields.tsx',{'react-native':s.rn,'@/components/ui/GoPressable':{GoPressable:s.rn.Pressable},'@expo/vector-icons':{Feather:()=>null},'@/components/notes/GoNoteDatePicker':{GoNoteDatePicker:()=>null},'@/contexts/LanguageContext':{useLanguage:()=>({locale:'es-ES'})},'@/lib/deviceSpeechRecognition':{createDeviceSpeechRecognition:()=>({nativeOnly:true})},'@/hooks/useBookingVoice':{useBookingVoice:(cb,options)=>{receive=cb;assert.ok(options.localRecognition.nativeOnly);return voice;}},'@/lib/goNotePreparation':{prepareGoNote:prepare}}).GoReminderFields;
 function Shell(){const [value,setValue]=React.useState(draft);return React.createElement(C,{...props,draft:value,onChange:next=>{draft=next;setValue(next);},onOpenAi:()=>calls.push('ai'),onOpenClock:()=>calls.push('clock')});}
 const render=async next=>{props={...props,...next};await settle(()=>root.render(React.createElement(Shell)));};await render({});
 return{...s,container,calls,voice,get draft(){return draft;},emit:text=>settle(()=>receive(text)),render,tap:id=>settle(()=>s.hosts.get(id).onPress()),edit:(id,text)=>settle(()=>s.hosts.get(id).onChangeText(text)),close:()=>settle(()=>root.unmount())};
}
test('spoken reminder is prepared as editable fields, with explicit ambiguity choices and no automatic save',async()=>{
 const calls=[],ui=await reminderFixture(async(text,options)=>{calls.push(options);return{patch:{title:'Llamar a Nelson',content:text,dateISO:'2026-12-04'},timeChoices:['10:00','22:00']};});
 try{await ui.emit('Recuérdame llamar a Nelson');assert.equal(ui.draft.title,'Llamar a Nelson');assert.equal(ui.draft.time,'');assert.equal(calls[0].localOnly,true);await ui.tap('reminder-time-choice-10:00');assert.equal(ui.draft.time,'10:00');await ui.tap('reminder-time');assert.ok(ui.calls.includes('clock'));assert.ok(!ui.calls.includes('save'));ui.voice.status='listening';await ui.render({});const before=ui.calls.length;await ui.tap('go-reminder-ai');assert.deepEqual(ui.calls.slice(before),['abort','ai']);}finally{await ui.close();}
});
test('late preparation cannot overwrite a manual edit or a different identity; closing aborts recognition',async()=>{
 for(const action of ['manual','identity','close']){let release;const gate=new Promise(r=>release=r),ui=await reminderFixture(()=>gate);
 try{await ui.emit('Petición original');if(action==='manual')await ui.edit('reminder-title','Cambio manual');if(action==='identity')await ui.render({identity:'B'});if(action==='close')await ui.render({visible:false});release({patch:{title:'Respuesta tardía'}});await settle();assert.notEqual(ui.draft.title,'Respuesta tardía');if(action==='manual')assert.equal(ui.draft.title,'Cambio manual');if(action!=='manual')assert.ok(ui.calls.includes('abort'));}finally{await ui.close();}}
});
test('Expo Go limitation is visible and the manual input stays usable, without pretending to listen',async()=>{
 const ui=await reminderFixture(async()=>({patch:{}}));try{ui.voice.error='Expo Go no incluye reconocimiento de voz directo.';await ui.render({});assert.match(ui.container.textContent,/dictado del teclado/);await ui.edit('reminder-content','Contenido manual');assert.equal(ui.draft.content,'Contenido manual');}finally{await ui.close();}
});
