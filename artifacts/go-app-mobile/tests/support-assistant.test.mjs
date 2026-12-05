import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const ts=createRequire(import.meta.url)('typescript');
const nodes=t=>!t||typeof t!=='object'?[]:[t,...(t.children??[]).flatMap(nodes)];
const tick=()=>new Promise(setImmediate);
function fixture(respond){
 let cursor=0,slots=[],effects=[],receive,options,starts=0,keyboardVisible=false;const scopes=[],dispatched=[],accepted=[],closed=[],events=new Map(),dimensions={width:390,height:844};
 const React={createElement:(type,props,...children)=>({type,props:props??{},children:(type==='GoAiLimitNotice'?[children[0]({indicator:{type:'AiNoticeToggle',props:{},children:[]},notice:null})]:children).flat(Infinity)}),
  useState(value){const i=cursor++;slots[i]??={value:typeof value==='function'?value():value};return[slots[i].value,v=>{slots[i].value=typeof v==='function'?v(slots[i].value):v;}];},
  useRef:value=>React.useState({current:value})[0],
  useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((v,k)=>!Object.is(v,old.deps[k]))){slots[i]={deps};effects.push(()=>{old?.cleanup?.();slots[i].cleanup=fn();});}}};
 const a={messages:[],phase:'collect',request:{},panel:null,notice:'',busy:'',setNotice(v){a.notice=v;},setBusy(v){a.busy=v;},say(text,role='assistant'){a.messages.push({id:a.messages.length,text,role});},invalidate(){a.busy="";},setPanel(v){a.panel=v;}};
 const native=new Proxy({Platform:{OS:'ios'},useWindowDimensions:()=>dimensions,Keyboard:{isVisible:()=>keyboardVisible,dismiss(){keyboardVisible=false;events.get('keyboardDidHide')?.({duration:0});},addListener:(name,fn)=>{events.set(name,fn);return{remove(){events.delete(name);}};}}},{get:(o,k)=>o[k]??k});
 const ui=new Proxy({s:new Proxy({conversation:{gap:12,padding:16,paddingBottom:20}},{get:(o,k)=>o[k]??{}})},{get:(o,k)=>o[k]??k});
 const modules={'@/components/ui/GoToolRail':{GoToolAction:'GoToolAction',GoToolPanel:'GoToolPanel',GoToolRailToggle:'GoToolRailToggle'},'@/components/ui/GoNavigationFloating':{GoNavigationFloating:'GoNavigationFloating'},'@/components/ui/GoCloseButton':{GoCloseButton:'GoCloseButton'},'@/components/landing/SupportVoiceNotice':{SupportVoiceNotice:'SupportVoiceNotice'},react:{...React,default:React},'react-native':native,'react-native-gesture-handler':{GestureHandlerRootView:'Root'},'@expo/vector-icons':{Feather:'Feather'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34})},'expo-image-picker':{},'expo-document-picker':{},'expo-status-bar':{StatusBar:'StatusBar'},
  '@/components/ui/GoScreenModal':{GoScreenModal:'Modal'},'@/components/ui/GoScreenCloseSurface':{GoScreenCloseSurface:'Root',GoScreenCloseGuide:'Guide'},'./AssistantCloseControls':{AssistantCloseControls:'Close'},'./BookingAssistantPanels':{BookingAssistantPanels:'Panels'},'./BookingAssistantUI':ui,'./ListeningIndicator':{ListeningIndicator:'Indicator',listeningPlacement:()=>null},
  '@workspace/api-zod':{bookingDockOrder:()=>['menu','attach','go','actions','zone']},'@/lib/bookingAssistant':{assistantApi:async()=>({interpretation:false,transcription:false})},'@/hooks/useGoDockPreference':{useGoDockPreference:()=>({position:'right'})},'@/hooks/useAssistantZoneScope':{useAssistantZoneScope:()=>({ready:true,scope:{userId:'a'}})},
  '@/hooks/useBookingAssistant':{useBookingAssistant:p=>{scopes.push(p);return a;}},'@/hooks/useGoActions':{useGoActions:(_,scope)=>{scopes.push({actionScope:scope});return{manager:{state:null},choices:[],dispatch:(...v)=>dispatched.push(v)};}},
  '@/hooks/useBookingVoice':{useBookingVoice:(callback,configuration)=>{receive=callback;options=configuration;return{status:'idle',error:'',transcript:'',abort(){},start(){starts++;},stop(){}};}}};
 modules['@/components/ai/GoAiIdentity']={GoAiIdentity:'GoAiIdentity'};modules['@/lib/goAiVisualState']={assistantActivity:({speaking})=>speaking?'speaking':'available'};modules['./GoAiLimitNotice']={GoAiLimitNotice:'GoAiLimitNotice'};
 modules['@/components/ui/GoPressable']={GoPressable:'GoPressable'};
 modules['./GoChatMarkdown']={GoChatMarkdown:'GoChatMarkdown'};
 const context={exports:{},require:n=>{if(n in modules)return modules[n];throw Error(n);}};
 vm.runInNewContext(ts.transpileModule(readFileSync('components/booking-assistant/BookingAssistantScreen.tsx','utf8'),{compilerOptions:{esModuleInterop:false,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText,context);
 const props={visible:true,onClose:()=>closed.push(true),consultation:{scopeKey:'support:a',title:'Comunicar incidencia',sourceText:'Borrador original',respond,onAcceptDraft:(...v)=>accepted.push(v)}};
 return{a,props,scopes,dispatched,accepted,closed,dimensions,keyboard(shown){keyboardVisible=shown;events.get(shown?'keyboardWillShow':'keyboardDidHide')?.({duration:0});},get voiceOptions(){return options;},get voiceStarts(){return starts;},receive:text=>receive(text,false),render(p=props){cursor=0;effects=[];const tree=context.exports.BookingAssistantScreen(p);effects.forEach(fn=>fn());return tree;}};
}
const input=tree=>nodes(tree).find(n=>n.type==='TextInput');
const send=tree=>nodes(tree).find(n=>n.type==='GoSendButton');

test('embedded catalogue reuses the same chat and composer, applies a link prefill and blocks processing without dispatching bookings',async()=>{
 let calls=0;const f=fixture(async()=>{calls++;return {answer:'Para revisar'};});
 f.props.embedded=true;f.props.consultation={...f.props.consultation,compactConversation:true,pending:true,composerPrefill:{key:1,text:'https://catalogue.example'},voiceOptions:{directRecognition:{locale:'es-ES'}},inputMaxLength:4000};
 f.render();let tree=f.render();assert.equal(tree.type.name,'EmbeddedAssistantSurface');
 assert.equal(input(tree).props.value,'https://catalogue.example');assert.equal(input(tree).props.maxLength,4000);assert.equal(send(tree).props.disabled,true);
 send(tree).props.onPress();await tick();assert.equal(calls,0);assert.equal(f.dispatched.length,0);
 f.props.consultation={...f.props.consultation,pending:false};tree=f.render();send(tree).props.onPress();await tick();assert.equal(calls,1);assert.equal(f.dispatched.length,0);
});
test('the existing assistant opens a read-only support context and unavailable AI preserves typed and dictated queries',async()=>{
 const f=fixture();f.render();let tree=f.render();assert.ok(f.scopes.every(v=>'actionScope'in v?v.actionScope===null:v.scope===null&&!v.scopeReady));assert.equal(f.voiceOptions.requireTranscriptionReady,true);
 input(tree).props.onChangeText('Consulta escrita');tree=f.render();send(tree).props.onPress();await tick();tree=f.render();assert.equal(input(tree).props.value,'Consulta escrita');assert.match(f.a.notice,/borrador sigue intacto/);assert.equal(f.dispatched.length,0);
 f.receive('Consulta hablada');await tick();tree=f.render();assert.equal(input(tree).props.value,'Consulta hablada');assert.equal(f.dispatched.length,0);assert.equal(nodes(tree).filter(n=>n.type==='GoPressable').length,1,'only existing GO voice dock action; no booking/task menus');
});
test('one consultation at a time yields a reviewable proposal; only its explicit accept button returns text',async()=>{
 let release,calls=0;const f=fixture(()=>{calls++;return new Promise(r=>release=r);});f.render();let tree=f.render();input(tree).props.onChangeText('Ordena este texto');tree=f.render();const submit=send(tree).props.onPress;submit();submit();assert.equal(calls,1);assert.equal(f.accepted.length,0);
 release({answer:'Puedes expresarlo así.',draft:'Propuesta para revisar'});await tick();tree=f.render();assert.equal(f.accepted.length,0);const review=nodes(tree).find(n=>n.props.testID==='assistant-draft-review');assert.ok(review);nodes(review).find(n=>n.type==='Action').props.onPress();assert.deepEqual(f.accepted,[['Propuesta para revisar','Borrador original']]);assert.equal(f.closed.length,1);assert.equal(f.dispatched.length,0);
});
test('sending appears immediately, clears the composer and restores text after a failed response without a duplicate',async()=>{
 let reject;const f=fixture(()=>new Promise((_,r)=>reject=r));f.render();let tree=f.render();
 input(tree).props.onChangeText('Mensaje pendiente');tree=f.render();send(tree).props.onPress();tree=f.render();
 assert.equal(input(tree).props.value,'');assert.equal(nodes(tree).filter(n=>n.props.testID==='central-ai-pending-message').length,1);
 assert.equal(nodes(tree).filter(n=>n.props.testID==='central-ai-preparing').length,1);
 reject(Error('Sin conexión'));await tick();tree=f.render();
 assert.equal(input(tree).props.value,'Mensaje pendiente');assert.equal(nodes(tree).filter(n=>n.props.testID==='central-ai-pending-message').length,0);
 assert.equal(f.a.messages.length,0);
 f.props.consultation={...f.props.consultation,respond:async()=>({answer:'Respuesta recuperada'})};
 tree=f.render();send(tree).props.onPress();await tick();tree=f.render();
 assert.equal(input(tree).props.value,'');assert.equal(f.a.messages.length,2);
 assert.equal(f.a.messages.filter(message=>message.role==='user'&&message.text==='Mensaje pendiente').length,1);
});
test('closing or changing account invalidates an in-flight AI reply; failed queries remain editable',async()=>{
 let release;const f=fixture(()=>new Promise(r=>release=r));f.render();let tree=f.render();input(tree).props.onChangeText('Consulta privada');tree=f.render();send(tree).props.onPress();nodes(tree).find(n=>n.type==='GoCloseButton').props.onPress();release({answer:'Respuesta antigua',draft:'Borrador antiguo'});await tick();tree=f.render();assert.equal(nodes(tree).some(n=>n.props.testID==='assistant-draft-review'),false);assert.equal(f.a.messages.length,0);
 f.props.consultation={...f.props.consultation,scopeKey:'support:b',respond:async()=>{throw Error('offline');}};f.render();tree=f.render();input(tree).props.onChangeText('Reintentar');tree=f.render();send(tree).props.onPress();await tick();tree=f.render();assert.equal(input(tree).props.value,'Reintentar');assert.match(f.a.notice,/Conservamos el texto/);assert.equal(f.dispatched.length,0);
});
test('a history consultation has no replacement action and opening any consultation never starts dictation automatically',async()=>{
 const f=fixture(async()=>({answer:'Respuesta',draft:'No sustituir historial'}));f.props.consultation.onAcceptDraft=undefined;f.render();let tree=f.render();assert.equal(typeof tree.props.onShow,'function');tree.props.onShow();input(tree).props.onChangeText('Ayuda');tree=f.render();send(tree).props.onPress();await tick();tree=f.render();assert.equal(nodes(tree).some(n=>n.props.testID==='assistant-draft-review'),false);assert.equal(f.accepted.length,0);assert.equal(f.dispatched.length,0);
});

test('approved assistant keeps GO then close above the editor on the dominant side, also with keyboard and grown text',()=>{
 for(const width of [320,375,430,768])for(const handedness of ['left','right'])for(const footerHeight of [78,122,166]){
  const f=fixture();f.dimensions.width=width;f.props.handedness=handedness;f.render();let tree=f.render();const composer=nodes(tree).find(n=>n.props.testID==='support-assistant-composer');
  const owner=nodes(tree).find(n=>n.children.includes(composer));owner.props.onLayout({nativeEvent:{layout:{height:footerHeight}}});f.keyboard(true);tree=f.render();const group=nodes(tree).find(n=>n.props.testID==='support-assistant-thumb-controls'),editor=nodes(tree).find(n=>n.props.testID==='support-assistant-composer');
  const floating=nodes(tree).find(n=>n.type==='GoNavigationFloating');assert.equal(floating.props.protectedBottom,footerHeight+10);assert.equal(floating.props.keyboardVisible,true);assert.equal(floating.props.keyboardResponsive,true);assert.equal(floating.props.handedness,handedness);assert.equal(floating.props.width,136);assert.equal(group.props.style.flexDirection,handedness==='right'?'row':'row-reverse');assert.equal(editor.props.style.flexDirection,group.props.style.flexDirection);assert.ok(!nodes(editor).includes(group),'floating actions have a full-size hit host');
  assert.equal(group.children[1].type,'GoCloseButton');assert.equal(nodes(group.children[0]).filter(n=>n.type==='GoPressable').length,1);assert.ok(64+64+8<width-44);assert.equal(nodes(tree).some(n=>n.type==='Close'),false);assert.ok(nodes(editor).some(n=>n.type==='GoSendButton'));assert.ok(nodes(tree).find(n=>n.type==='TextInput').props.scrollEnabled);
  input(tree).props.onChangeText('Borrador de consulta');tree=f.render();nodes(tree).find(n=>n.type==='GoCloseButton').props.onPress();assert.equal(f.closed.length,0);tree=f.render();assert.equal(input(tree).props.value,'Borrador de consulta');nodes(tree).find(n=>n.type==='GoCloseButton').props.onPress();assert.equal(f.closed.length,1);
 }
});

test('support message send is disabled without a real responder; a configured responder can answer without sending any form',async()=>{
 const f=fixture();f.render();let tree=f.render();input(tree).props.onChangeText('Consulta');tree=f.render();assert.equal(send(tree).props.disabled,true);
 let calls=0;f.props.consultation={...f.props.consultation,respond:async()=>{calls++;return{answer:'Respuesta autorizada'};}};tree=f.render();assert.equal(send(tree).props.disabled,false);send(tree).props.onPress();await tick();assert.equal(calls,1);assert.equal(f.dispatched.length,0);assert.equal(f.accepted.length,0);
});

test('central GO sits above back in one mirrored draggable column; preferences only mount inside the opened gear panel',()=>{
 for(const handedness of ['left','right']){
  const f=fixture(async()=>({answer:'Respuesta'}));f.props.handedness=handedness;
  f.props.consultation={...f.props.consultation,navigationKey:'central-assistant',compactConversation:true,settings:'Account settings'};
  f.render();let tree=f.render();
  const group=nodes(tree).find(n=>n.props.testID==='support-assistant-thumb-controls'),floating=nodes(tree).find(n=>n.type==='GoNavigationFloating');
  assert.equal(group.props.style.flexDirection,'column');assert.equal(group.props.style.alignItems,'center');assert.equal(group.children[1].type,'GoCloseButton');
  assert.equal(floating.props.width,64);assert.equal(floating.props.height,136);assert.equal(floating.props.handedness,handedness);
  assert.equal(nodes(tree).some(n=>n.props.testID==='central-ai-settings-panel'),false);
  const warning=nodes(tree).find(n=>n.type==='GoAiLimitNotice');assert.equal(warning.props.visible,true);assert.equal(warning.props.appearance,'light');
  nodes(tree).find(n=>n.props.testID==='central-ai-settings-toggle').props.onPress();tree=f.render();
  assert.ok(nodes(tree).find(n=>n.props.testID==='central-ai-settings-panel'));assert.equal(nodes(tree).find(n=>n.type==='GoNavigationFloating').props.pointerEvents,'none');
  nodes(tree).find(n=>n.props.testID==='central-ai-settings-toggle').props.onPress();tree=f.render();assert.equal(nodes(tree).some(n=>n.props.testID==='central-ai-settings-panel'),false);
 }
});


test('central conversation keeps the keyboard composer without showing or starting unavailable voice',async()=>{
 const requests=[];
 const f=fixture(async text=>{requests.push(text);return{answer:'Consulta recibida'};});
 f.props.listenRequest=1;
 f.props.consultation={...f.props.consultation,navigationKey:'central-assistant',compactConversation:true,voiceEnabled:false};
 let tree=f.render();tree.props.onShow();
 assert.equal(f.voiceStarts,0);
 const identity=t=>nodes(t).find(node=>node.props.testID==='central-ai-passive-identity');
 assert.equal(identity(tree).props.activity,'available');
 assert.equal(nodes(tree).some(node=>node.props.accessibilityLabel==='Escuchar con GO'),false);
 f.props.consultation.speaking=true;
 assert.equal(identity(f.render()).props.activity,'speaking');
 assert.equal(nodes(tree).find(node=>node.type==='SupportVoiceNotice').props.message,'');
 input(tree).props.onChangeText('Recomiéndame una peluquería para mañana');
 tree=f.render();send(tree).props.onPress();await tick();
 assert.deepEqual(requests,['Recomiéndame una peluquería para mañana']);
});

test('contextual GO reviews dictated text before sending it to the action', async () => {
 const requests=[];
 const f=fixture(async text=>{requests.push(text);return {answer:'Guardado'};});
 f.props.consultation.reviewVoiceText=true;
 f.render();
 f.receive('Apunta una nota');
 await tick();
 assert.deepEqual(requests,[]);
 let tree=f.render();
 assert.equal(input(tree).props.value,'Apunta una nota');
 input(tree).props.onChangeText('Apunta una nota corregida');
 tree=f.render();
 send(tree).props.onPress();
 await tick();
 assert.deepEqual(requests,['Apunta una nota corregida']);
});

test('iPhone keyboard dictation focuses the existing composer once and sends only the edited draft', async () => {
 const requests=[];
 const f=fixture(async text=>{requests.push(text);return {answer:'Respuesta de GO'};});
 f.props.consultation={...f.props.consultation,compactConversation:true,voiceEnabled:false,keyboardDictation:true,reviewVoiceText:true};
 let tree=f.render();
 let focusCount=0;
 input(tree).props.ref.current={focus:()=>{focusCount++;}};
 tree.props.onShow();
 assert.equal(focusCount,0,'opening without the voice action leaves the keyboard closed');
 f.props.listenRequest=42;
 tree=f.render();
 tree.props.onShow();
 tree.props.onShow();
 assert.equal(focusCount,1);
 assert.equal(f.voiceStarts,0);
 const dictate=nodes(tree).find(node=>node.props.accessibilityLabel==='Dictar con el teclado');
 dictate.props.onPress();
 assert.equal(focusCount,2);
 input(tree).props.onChangeText('Borrador dictado');
 tree=f.render();
 input(tree).props.onChangeText('Borrador corregido');
 assert.deepEqual(requests,[]);
 send(f.render()).props.onPress();
 await tick();
 assert.deepEqual(requests,['Borrador corregido']);
});

test('the native GO request keeps previous text and only extends the draft on recognition', async () => {
 const requests=[];
 const f=fixture(async text=>{requests.push(text);return {answer:'Respuesta de GO'};});
 f.props.listenRequest=43;
 f.props.consultation={...f.props.consultation,compactConversation:true,voiceEnabled:true,reviewVoiceText:true};
 let tree=f.render();
 tree.props.onShow();
 assert.equal(f.voiceStarts,1);
 input(tree).props.onChangeText('Buenos días.');
 f.render();
 f.receive('Quiero hacer una consulta.');
 tree=f.render();
 assert.equal(input(tree).props.value,'Buenos días. Quiero hacer una consulta.');
 assert.deepEqual(requests,[]);
 send(tree).props.onPress();
 await tick();
 assert.deepEqual(requests,['Buenos días. Quiero hacer una consulta.']);
});

test('central landscape and keyboard keep a short mirrored dock, keep the header notice separate from settings',()=>{
 for(const handedness of ['left','right'])for(const landscape of [false,true]){
  const f=fixture(async()=>({answer:'Respuesta'}));f.props.handedness=handedness;if(landscape){f.dimensions.width=844;f.dimensions.height=390;}
  f.props.consultation={...f.props.consultation,navigationKey:'central-assistant',compactConversation:true,settings:'Voice preferences'};f.render();let tree=f.render();if(!landscape){f.keyboard(true);tree=f.render();}
  const floating=nodes(tree).find(node=>node.type==='GoNavigationFloating'),group=nodes(tree).find(node=>node.props.testID==='support-assistant-thumb-controls');assert.equal(floating.props.height,64);assert.equal(floating.props.width,136);assert.equal(group.props.style.flexDirection,handedness==='left'?'row-reverse':'row');
  const warning=nodes(tree).find(node=>node.type==='GoAiLimitNotice');assert.equal(warning.props.visible,true);
  assert.ok(nodes(tree).find(node=>node.type==='AiNoticeToggle'));
  nodes(tree).find(node=>node.props.testID==='central-ai-settings-toggle').props.onPress();tree=f.render();assert.ok(nodes(tree).find(node=>node.props.testID==='central-ai-settings-panel'));const editor=nodes(tree).find(node=>node.props.testID==='support-assistant-composer'),footer=nodes(tree).find(node=>node.children.includes(editor));assert.equal(footer.props.style.display,'none');
  const gear=nodes(tree).find(node=>node.props.testID==='central-ai-settings-toggle');assert.ok(gear.props.style.width>=56);assert.equal(gear.props.accessibilityState.expanded,true);gear.props.onPress();tree=f.render();assert.equal(nodes(tree).some(node=>node.props.testID==='central-ai-settings-panel'),false);
 }
});

test('the golden GO starts a native dialogue on presentation, interrupts a reply and has a separate end control', () => {
 const events=[];
 const f=fixture();
 f.props.listenRequest=99;
 f.props.consultation={...f.props.consultation,compactConversation:true,voiceEnabled:true,voiceDialogue:{
  state:{phase:'idle'},start:()=>events.push('start'),interrupt:()=>events.push('interrupt'),stop:()=>events.push('end'),
 }};
 let tree=f.render();
 tree.props.onShow();
 tree.props.onShow();
 assert.deepEqual(events,['start']);
 assert.equal(f.voiceStarts,0);
 f.props.consultation.voiceDialogue.state={phase:'speaking'};
 tree=f.render();
 nodes(tree).find(n=>n.props.accessibilityLabel==='Interrumpir y volver a escuchar').props.onPress();
 nodes(tree).find(n=>n.props.testID==='central-ai-end-dialogue').props.onPress();
 input(tree).props.onFocus();
 assert.deepEqual(events,['start','interrupt','end','end']);
 assert.ok(input(tree).props.editable);
});
