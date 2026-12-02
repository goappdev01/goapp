import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),{React}=h;
const settle=async fn=>React.act(async()=>{await fn?.();for(let i=0;i<12;i++)await Promise.resolve();});
function surface(){const hosts=new Map(),host=name=>({children,...props})=>{if(props.testID||props.accessibilityLabel)hosts.set(props.testID||props.accessibilityLabel,props);return React.createElement('div',null,children);};const rn={...h.rn,View:host('View'),Text:host('Text'),TextInput:host('Input'),Pressable:host('Pressable')};return{hosts,rn};}
test('calculator UI calculates, replaces completed results, reports zero division and keeps GO IA accessible',async()=>{
 const s=surface(),api=h.evaluate('lib/goCalculator.ts'),Component=h.evaluate('components/landing/GoCalculator.tsx',{'react-native':s.rn,'@/components/ui/GoPressable':{GoPressable:s.rn.Pressable},'@/lib/goCalculator':api}).GoCalculator,container=h.document.createElement('div'),root=h.createRoot(container);let ai=0;
 try{await settle(()=>root.render(React.createElement(Component,{onOpenAi:()=>ai++})));for(const k of ['2','+','3','='])await settle(()=>s.hosts.get(k).onPress());assert.equal(s.hosts.get('go-calculator-expression').value,'5');await settle(()=>s.hosts.get('7').onPress());assert.equal(s.hosts.get('go-calculator-expression').value,'7');
 await settle(()=>s.hosts.get('go-calculator-expression').onChangeText('1÷0'));await settle(()=>s.hosts.get('=').onPress());assert.match(container.textContent,/dividir entre cero/);await settle(()=>s.hosts.get('go-calculator-ai').onPress());assert.equal(ai,1);
 }finally{await settle(()=>root.unmount());}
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
