import presenterImports from "./screen-close-presenter.cjs";
import {shoppingPickupImports} from './shopping-pickup-ui.mjs';
import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./unified-note-fixture.cjs');
export async function shoppingFixture(){
 const disk=await h.diskFixture(),model=h.load('lib/shoppingNote.ts');
 const localSync={inspectShopping:async(scope,active)=>{if(!active())throw Error("El contexto de compra ha cambiado.");const lists=(await disk.store.readGoLog()).filter(row=>disk.model.noteInScope(row,scope)&&row.note?.shopping!==undefined);const activeListId=await disk.storage.getItem("shopping_note:"+encodeURIComponent(scope.userId)+":"+encodeURIComponent(scope.context)+":active_list");return {lists,recovery:null,activeListId};},syncShopping:async()=>{},updateShoppingLog:(_scope,active,update)=>disk.store.updateGoLog(update,()=>{if(!active())throw Error('El contexto de compra ha cambiado.');}),
  selectShoppingList:async(scope,_active,id)=>{const key='shopping_note:'+encodeURIComponent(scope.userId)+':'+encodeURIComponent(scope.context)+':active_list';if(id)await disk.storage.setItem(key,id);else await disk.storage.removeItem(key);}};
 const api=()=>h.load('lib/shoppingNoteStore.ts',{'@react-native-async-storage/async-storage':disk.storage,'./goTaskAccess':disk.access,'./goLogStore':new Proxy({},{get:(_target,key)=>disk.store[key]}),'./unifiedNotes':disk.model,'./shoppingNote':model,'./shoppingSync':localSync});
 const open=(scope=disk.scope,active=disk.active)=>api().openShoppingNote(scope,active);
 const run=(op,scope=disk.scope,active=disk.active)=>api().runShoppingOperation(scope,active,{operationId:model.shoppingId(),...op});
 const doc=()=>disk.rows.find(row=>row.ownerUserId===disk.scope.userId&&row.note?.shopping)?.note.shopping;
 const add=async(name,extra={})=>{const draft={...model.shoppingEditor(),name,category:model.suggestShoppingCategory(name,doc()),...extra};await run({type:'saveItem',draft});return doc().items.find(i=>i.id===draft.id);};
 return {disk,model,api,open,run,doc,add};
}

export async function shoppingUI(f,{handedness='right',width=390,height=844,fontScale=1,startList=true,nativeResponder=false,nativeNavigation=false,pickupPreview=false,scope=f.disk.scope,ready=true,
 adminAccess={userId:null,allowed:false,checking:false,unavailable:false},goView={view:'USER',isAdminView:false}}={}){
 // List-screen fixtures explicitly seed their synthetic destination before rendering; catalogue fixtures remain empty.
 const authorized=ready&&scope&&(goView.isAdminView
  ? adminAccess.allowed&&!adminAccess.checking&&!adminAccess.unavailable&&adminAccess.userId===scope.userId&&scope.context==='live:ADMIN'
  : /^(live|demo):USER$/.test(scope.context));
 if(startList&&authorized&&!f.disk.rows.some(row=>f.disk.model.noteInScope(row,scope)&&row.note?.shopping))await f.open(scope,()=>true);
 const {React}=h,hosts=new Map(),instances=new Map(),geometry=new Map(),gestures=new Map(),calls=[],alerts=[],frames=new Map();let frameId=0;
 const keyboard={visible:false,focused:null,listeners:new Map(),isVisible(){return this.visible;},addListener(name,fn){const set=this.listeners.get(name)||new Set();set.add(fn);this.listeners.set(name,set);return{remove:()=>set.delete(fn)};},
  show(){this.visible=true;for(const name of ['keyboardWillShow','keyboardDidShow'])for(const fn of this.listeners.get(name)||[])fn({});},
  dismiss(){keyboard.visible=false;keyboard.focused=null;for(const fn of keyboard.listeners.get('keyboardDidHide')||[])fn({});}};
 const host=name=>React.forwardRef((p,ref)=>{
  const token=React.useRef({}).current,live=React.useRef(p);live.current=p;
  if(p.testID){hosts.set(p.testID,p);instances.set(p.testID,token);}
  React.useImperativeHandle(ref,()=>({measureInWindow:fn=>fn(...(geometry.get(live.current.testID)||(live.current.testID==='shopping-reorder-viewport'?[0,80,width,400]:[12,100,width-24,70]))),
   scrollTo:options=>calls.push(['scrollTo',live.current.testID,options]),scrollResponderScrollNativeHandleToKeyboard:(...args)=>calls.push(['reveal',...args])}));
  React.useEffect(()=>()=>{if(live.current.testID&&instances.get(live.current.testID)===token){hosts.delete(live.current.testID);instances.delete(live.current.testID);}},[]);
  return React.createElement('div',{'data-native':name,'data-testid':p.testID},p.children);
 });
 const native={...h.rn,View:host('View'),Text:host('Text'),TouchableOpacity:host('Button'),TextInput:host('Input'),ScrollView:host('ScrollView'),KeyboardAvoidingView:host('KeyboardFrame'),Modal:host('Modal'),Keyboard:keyboard,
  PanResponder:nativeResponder?require("./native-pan.cjs").nativePan():{create:handlers=>({panHandlers:handlers})},Share:{share:async payload=>{calls.push(['share',payload]);return {action:'sharedAction'};}},
  useWindowDimensions:()=>({width,height,fontScale,scale:3}),Alert:{alert:(title,message,buttons)=>alerts.push({title,message,buttons})}};
 native.Animated={Value:class{constructor(v){this.value=v;}setValue(v){this.value=v;}stopAnimation(fn){fn?.(this.value);}interpolate(){return 0;}},View:host('AnimatedView'),timing:(value,options)=>({start:fn=>{calls.push(['animate',options]);value.setValue(options.toValue);fn?.({finished:true});}}),spring:(value,options)=>({start:fn=>{value.setValue(options.toValue);fn?.({finished:true});}})};
 native.TextInput.State={currentlyFocusedInput:()=>keyboard.focused};
 native.AccessibilityInfo={isReduceMotionEnabled:async()=>false};
 const gh={GestureHandlerRootView:native.View,GestureDetector:({gesture,children})=>{gestures.set(children.props.testID,gesture);return children;},Gesture:{Pan:()=>{
  const pan={};for(const key of ['enabled','activateAfterLongPress','maxPointers','runOnJS','cancelsTouchesInView','activeOffsetX','failOffsetY'])pan[key]=value=>{pan[key+'Value']=value;return pan;};
  for(const key of ['onBegin','onStart','onUpdate','onEnd','onFinalize'])pan[key]=fn=>{pan[key+'Handler']=fn;return pan;};return pan;
 },Native:()=>({native:true}),Simultaneous:(pan,native)=>({pan,native})}};
 const globals={__DEV__:pickupPreview,requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId;},cancelAnimationFrame:id=>frames.delete(id)};
 const board=h.load('components/boards/BoardDragSurface.tsx',{'react-native':native});
 const reorder=h.load('components/notes/ShoppingReorderSurface.tsx',{'react-native':native,'react-native-gesture-handler':gh,'@/components/boards/BoardDragSurface':board},globals);
 const keyboardHook=h.load('hooks/useGoNoteKeyboard.ts',{'react-native':native});
 const store={subscribeGoLog:f.disk.store.subscribeGoLog,getGoLogSnapshot:f.disk.store.getGoLogSnapshot};
 const taxonomy=h.load('lib/shoppingTaxonomy.ts',{'./shoppingNote':f.model});
 const experience=h.load('lib/shoppingExperience.ts',{'./shoppingNote':f.model,'./shoppingTaxonomy':taxonomy});
 const icons={Feather:host('Feather'),MaterialCommunityIcons:host('Illustration')};
 const swipe=h.load('components/ui/SwipeableRow.tsx',{'react-native':native,'react-native-gesture-handler':gh,'@expo/vector-icons':icons});
 const facts=h.load('lib/shoppingProductFacts.ts',{'./shoppingNote':f.model,'./shoppingMeasures':h.load('lib/shoppingMeasures.ts')});
 const row=h.load('components/notes/ShoppingProductRow.tsx',{'@/components/ui/GoPressable':{GoPressable:native.TouchableOpacity},'@/lib/shoppingProductFacts':facts,'react-native':native,'@expo/vector-icons':icons,'@/components/ui/SwipeableRow':swipe,'@/lib/shoppingNote':f.model,'@/lib/shoppingProductArt':h.load('lib/shoppingProductArt.ts',{'./shoppingNote':f.model})});
 const catalog=h.load('lib/shoppingCatalog.ts',{'./shoppingNote':f.model,'./shoppingTaxonomy':taxonomy});
 const orbitControl=h.load('components/notes/ShoppingOrbitControl.tsx',{'react-native':native,'react-native-svg':{__esModule:true,default:host('Svg'),Circle:host('Circle')}});
 const choice=h.load('components/notes/ShoppingCatalogChoice.tsx',{'react-native':native,'@/components/ui/GoPressable':{GoPressable:native.TouchableOpacity}});
 const listMenu=h.load('components/notes/ShoppingListOrbitMenu.tsx',{'react-native':native,'@expo/vector-icons':icons,'@/components/ai/GoAiIdentity':{GoAiIdentity:host('GoAiIdentity')},'@/components/ui/GoPressable':{GoPressable:native.TouchableOpacity},'@/lib/shoppingScreenLayout':h.load('lib/shoppingScreenLayout.ts')});
 const directory=h.load('components/notes/ShoppingTesoDirectory.tsx',{'react-native':native,'@/components/ui/GoPressable':{GoPressable:native.TouchableOpacity},'@/lib/shoppingTeso':h.load('lib/shoppingTeso.ts')});
 const personal=h.load('components/notes/ShoppingPersonalPanel.tsx',{'./ShoppingTesoDirectory':directory,'react-native':native,'@/components/ui/GoPressable':{GoPressable:native.TouchableOpacity},'@/lib/shoppingNote':f.model,'@/lib/shoppingTeso':h.load('lib/shoppingTeso.ts'),'@/lib/shoppingRecommendations':h.load('lib/shoppingRecommendations.ts',{'./shoppingNote':f.model}),'@/lib/shoppingComparison':h.load('lib/shoppingComparison.ts',{'./shoppingNote':f.model})});
 let navigationImports={};
 if(nativeNavigation){
  const hand=h.load('components/ui/GoNavigationHand.tsx'),safe={'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:20,left:0,right:0})}};
  const close=h.load('components/ui/GoCloseButton.tsx',{'react-native':native,'@expo/vector-icons':icons,'./goNavigationAppearance':{useNavigationOpacity:()=>75}});
  const fab=h.load('components/DraggableFAB.tsx',{'react-native':{...native,Dimensions:{get:()=>({width,height})}},...safe,'@/components/ui/GoNavigationHand':hand,'react-native-reanimated':{__esModule:true,default:{View:host('AnimatedFAB')},useSharedValue:value=>React.useRef({value}).current,useAnimatedStyle:fn=>fn(),withSpring:value=>value,runOnJS:fn=>fn},'react-native-gesture-handler':gh,'@react-native-async-storage/async-storage':f.disk.storage,'expo-haptics':{selectionAsync(){},impactAsync(){},ImpactFeedbackStyle:{Light:'light'}}});
  const floating=h.load('components/ui/GoNavigationFloating.tsx',{'react-native':native,...safe,'./GoNavigationHand':hand,'@/components/DraggableFAB':fab,'react-native-gesture-handler':gh});
  navigationImports={'@/components/ui/GoNavigationHand':hand,'@/components/ui/GoCloseButton':close,'@/components/ui/GoNavigationFloating':floating,'@/components/ui/GoScreenModal':h.load('components/ui/GoScreenModal.tsx',{'react-native':native,...presenterImports(native)})};
 }
 const pickupImports=pickupPreview?shoppingPickupImports(h,native,f,scope,calls,navigationImports,globals):{'./ShoppingPickupFlow':{ShoppingPickupFlow:()=>null}};
 const {GoShoppingNote}=h.load('components/notes/GoShoppingNote.tsx',{...pickupImports,'@/components/booking-assistant/GoAiLimitNotice':{GoAiLimitNotice:p=>p.children({indicator:null,notice:null})},'react-native':native,'react-native-gesture-handler':gh,'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:44,bottom:20,left:0,right:0})},'expo-linear-gradient':{LinearGradient:native.View},'expo-haptics':{selectionAsync:async()=>{calls.push(['haptic']);}},
  '@expo/vector-icons':icons,'@/components/ai/GoAiIdentity':{GoAiIdentity:host('GoAiIdentity')},'@/lib/goAiVisualState':h.load('lib/goAiVisualState.ts'),'@/lib/shoppingScreenLayout':h.load('lib/shoppingScreenLayout.ts'),'@/lib/shoppingProductArt':h.load('lib/shoppingProductArt.ts',{'./shoppingNote':f.model}),'@/lib/shoppingShare':h.load('lib/shoppingShare.ts',{'./shoppingNote':f.model}),'@/lib/shoppingExperience':experience,'@/lib/shoppingCatalog':catalog,'./ShoppingOrbitControl':orbitControl,'./ShoppingListOrbitMenu':listMenu,'./ShoppingProductRow':row,'./ShoppingPersonalPanel':personal,'@/lib/shoppingMeasures':h.load('lib/shoppingMeasures.ts'),'./ShoppingCatalogChoice':choice,'@/hooks/useBookingVoice':{useBookingVoice:()=>({status:'idle',error:'',abort(){},start:async()=>{calls.push(['voice-start']);},stop:async()=>{calls.push(['voice-stop']);}})},
  '@/components/ui/GoPressable':{GoPressable:native.TouchableOpacity},'@/components/ui/GoNavigationFloating':{GoNavigationFloating:({children,...props})=>React.createElement(native.View,{...props,testID:'shopping-navigation-frame'},children)},'@/components/ui/GoScreenModal':{GoScreenModal:native.Modal},'@/components/ui/GoCloseButton':{GoCloseButton:native.TouchableOpacity,GO_NAVIGATION_SIZE:64},'@/hooks/useGoNoteKeyboard':keyboardHook,
  '@/contexts/GoAdminAccessContext':{useAdminAccess:()=>adminAccess},'@/contexts/GoViewContext':{useGoView:()=>goView},'@/contexts/GoNotificationContext':{useGoNotification:()=>({deviceHaptics:true})},
  '@/lib/shoppingRecovery':h.load('lib/shoppingRecovery.ts'),'@/lib/goLogStore':store,'@/lib/unifiedNotes':f.disk.model,'@/lib/shoppingNoteStore':f.api(),'@/lib/shoppingNote':f.model,'./ShoppingReorderSurface':reorder,...navigationImports},globals);
 const container=h.document.createElement('div'),root=h.createRoot(container);let props={visible:true,ready,scope,handedness,onClose:()=>calls.push(['close'])};
 const idle=async()=>{for(let i=0;i<10;i++)await h.settle(()=>new Promise(setImmediate));};
 const render=async patch=>{props={...props,...patch};await h.settle(()=>root.render(React.createElement(GoShoppingNote,props)));await idle();};
 await render({});
 const tap=async id=>{assert.ok(hosts.has(id),'control exists: '+id);await h.settle(()=>{const target=hosts.get(id);if(nativeNavigation)target.onPressIn?.();return(target.onPress??target.onAccessibilityTap)();});await idle();};
 if(startList&&hosts.has('shopping-list'))await tap('shopping-list');
 const input=async(key,value)=>{assert.ok(hosts.has("shopping-field-"+key));await h.settle(()=>hosts.get("shopping-field-"+key).onChangeText(value));await idle();};
 return {hosts,instances,calls,alerts,frames,geometry,gestures,keyboard,container,render,idle,tap,input,run:h.settle,
  async frame(time){const pending=[...frames.values()];frames.clear();await h.settle(()=>pending.forEach(fn=>fn(time)));},close:()=>h.settle(()=>root.unmount())};
}

