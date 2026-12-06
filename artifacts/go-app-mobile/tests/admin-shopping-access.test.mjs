import presenterImports from "./helpers/screen-close-presenter.cjs";
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs'),{React,createRoot,document,rn,ts,evaluate}=h;
const contract=require('./helpers/admin-module-fixture.cjs');
const home=fs.readFileSync('app/index.tsx','utf8'),ast=ts.createSourceFile('home.tsx',home,99,true,4),nodes=[];
(function walk(n){nodes.push(n);ts.forEachChild(n,walk);})(ast);
const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
const decl=name=>nodes.find(n=>ts.isVariableDeclaration(n)&&n.name.getText(ast)===name);
const tracker=nodes.find(n=>ts.isCallExpression(n)&&n.expression.getText(ast)==='useEffect'&&n.arguments[0]?.getText(ast).includes('const entry = adminModuleReturnRef.current;')).arguments[0].getText(ast);
function route(options={}){
 const calls=[],scope={exports:{},ADMIN_MODULE_REVIEW:contract.ADMIN_MODULE_REVIEW,adminModuleOpeningRef:{current:false},adminModuleReturnRef:{current:null},shoppingFromLanding:{current:false},notesOpen:false,
  adminAccess:{userId:'synthetic-admin',allowed:true,checking:false,unavailable:false,isOwner:false,refresh:async()=>true},goView:{isAdminView:true,view:'ADMIN',loaded:true},
  captureAuthIdentity:async()=>({userId:'synthetic-admin'}),isAuthIdentityCurrent:async()=>true,setAdminModulesLandingReturn:v=>calls.push(['return',v]),setAdminDashOpen:v=>calls.push(['admin',v]),setNotesOpen:v=>{scope.notesOpen=v;},
  openUnifiedNoteComposer:seed=>{calls.push(['shopping',seed]);scope.notesOpen=true;},showToast:()=>calls.push(['error']),messagesOpen:false,goChatOpen:false,sportsEventsOpen:false,humanityOpen:false,rutasMode:false,supportAdminOpen:false,empresaOpen:false,handleSelectOwnerView:async()=>false,
  ...options};
 const entry=nodes.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='openLandingShopping');
 vm.runInNewContext(compile(entry.getText(ast)+'\nexports.open='+decl('openAdminBusinessModule').initializer.getText(ast)+'; exports.track='+tracker+';'),scope);
 return{scope,calls,open:scope.exports.open,track:scope.exports.track};
}

test('ADMIN catalogue registers one existing supermarket module without commercial activation or a fake percentage',()=>{
 const modules=contract.ADMIN_BUSINESS_MODULES.filter(m=>m.key==='compras');assert.equal(modules.length,1);assert.equal(modules[0].emoji,'🛒');assert.equal(modules[0].label,'GO Compras');assert.match(modules[0].desc,/Supermercados/);assert.equal(modules[0].commercial,undefined);
 const review=contract.ADMIN_MODULE_REVIEW.compras;assert.equal(review.destination,'shopping');assert.equal(review.state,'development');
 const assessment=contract.initialAdminModuleAssessment('compras');assert.equal(assessment.percent,null);assert.equal(assessment.basis,'pending');
 for(const source of review.sources)assert.ok(fs.existsSync('../../'+source));
});

test('opening revalidates identity and permissions, reuses the cart entry and returns to the same module list',async()=>{
 const f=route();assert.equal(await f.open('compras'),true);assert.equal(f.scope.shoppingFromLanding.current,true);
 assert.equal(f.calls.filter(c=>c[0]==='shopping').length,1);assert.deepEqual(JSON.parse(JSON.stringify(f.calls.find(c=>c[0]==='shopping')[1])),{shopping:true});
 assert.ok(!f.calls.some(c=>c[0]==='admin'),'keep the current native ADMIN presenter open');
 assert.equal(f.scope.adminModuleReturnRef.current.destination,'shopping');f.track();assert.equal(f.scope.adminModuleReturnRef.current.entered,true);
 f.scope.notesOpen=false;f.track();assert.equal(f.scope.adminModuleReturnRef.current,null);assert.deepEqual(f.calls.at(-1),['admin',true]);
 for(const options of [{adminAccess:{userId:'synthetic-admin',allowed:false}},{goView:{isAdminView:false}},{isAuthIdentityCurrent:async()=>false},{captureAuthIdentity:async()=>({userId:'other-user'})},{adminAccess:{userId:'synthetic-admin',allowed:true,refresh:async()=>false}}]){const denied=route(options);assert.equal(await denied.open('compras'),false);assert.equal(denied.calls.filter(c=>c[0]==='shopping').length,0);}
});

test('duplicate presses cannot open twice and revoked ADMIN closes its overlay',async()=>{
 let finish;const waiting=new Promise(resolve=>{finish=resolve;});const f=route({adminAccess:{userId:'synthetic-admin',allowed:true,checking:false,unavailable:false,refresh:()=>waiting}});
 const first=f.open('compras');await Promise.resolve();assert.equal(await f.open('compras'),false);finish(true);assert.equal(await first,true);assert.equal(f.calls.filter(c=>c[0]==='shopping').length,1);
 f.track();f.scope.adminAccess.allowed=false;f.track();assert.equal(f.scope.notesOpen,false);assert.equal(f.scope.adminModuleReturnRef.current,null);
});

test('Home routes the one shopping editor into ADMIN, not a second sibling native modal',()=>{
 const dashboard=nodes.find(n=>ts.isJsxSelfClosingElement(n)&&n.tagName.getText(ast)==='GoAdminDashboard');const overlay=dashboard.attributes.properties.find(p=>p.name?.getText(ast)==='moduleOverlay');assert.ok(overlay);assert.match(overlay.getText(ast),/adminDashOpen.*shopping.*renderUnifiedNoteEditor/);
 assert.ok(home.includes('!(adminDashOpen && adminModuleReturnRef.current?.destination === "shopping") && renderUnifiedNoteEditor()'));
 assert.ok(!home.includes('case "shopping": setGoView'),'opening does not change enterprise identity');
});

test('real ADMIN modal and common GO host present Shopping with one native modal and close back to ADMIN',async()=>{
 const nativeOpen=new Map();let sequence=0,closeChild,closed=0,panelProps;
 const View=p=>React.createElement('div',{},typeof p.children==='function'?p.children({pressed:false}):p.children);
 function NativeModal(p){const id=React.useRef(++sequence).current;React.useEffect(()=>{if(p.visible)nativeOpen.set(id,p);else nativeOpen.delete(id);return()=>nativeOpen.delete(id);},[p.visible,p.onRequestClose]);return p.visible?React.createElement(View,p):null;}
 const native={...rn,View,Modal:NativeModal,SafeAreaView:View,TouchableOpacity:View,Dimensions:{get:()=>({width:390,height:844})},StyleSheet:{create:x=>x,absoluteFill:{position:'absolute',top:0,bottom:0,left:0,right:0}}};
 const host=evaluate('components/ui/GoScreenModal.tsx',{'react-native':native,...presenterImports(native)});
 const imports={react:React,'react-native':native,'@workspace/api-zod':contract,'expo-web-browser':{openBrowserAsync:async()=>({type:'dismiss'})},'@expo/vector-icons':{Feather:()=>null},'expo-status-bar':{StatusBar:()=>null},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:47,bottom:34,left:0,right:0})},'@/components/debug/OwnerContextIndicator':{OwnerContextModal:NativeModal},'@/components/ui/GoScreenModal':host,'@/components/ui/GoPressable':{GoPressable:View},'@/components/ui/GoCloseButton':{GoCloseButton:()=>null},'@/components/ui/GoNavigationRail':{GoNavigationRail:()=>null},'@/hooks/useGoNoteKeyboard':{useGoNoteKeyboard:()=>({visible:false,dismiss:async()=>{},isActive:()=>false})},'@/contexts/GoAdminAccessContext':{useAdminAccess:()=>({allowed:true,userId:'synthetic-admin',isOwner:true})},'@/contexts/GoViewContext':{useGoView:()=>({isAdminView:true,isOwner:true})},'@/contexts/LanguageContext':{useLanguage:()=>({lang:'es'})},'./AdminBusinessModulesPanel':{AdminBusinessModulesPanel:p=>{panelProps=p;return React.createElement(View,{},'ADMIN MODULES');}}};
 const scope={exports:{},URL,process:{env:{}},console,require:name=>{if(name in imports)return imports[name];if(name.startsWith('.'))return new Proxy({},{get:()=>View});throw Error('Unexpected '+name);}};
 vm.runInNewContext(compile(fs.readFileSync('components/empresa/GoAdminDashboard.tsx','utf8')),scope);
 function Shopping(){return React.createElement(host.GoScreenModal,{visible:true,onRequestClose:()=>closeChild()},React.createElement(View,{},'EXISTING SHOPPING'));}
 function Root(){const [shopping,setShopping]=React.useState(true);closeChild=()=>setShopping(false);return React.createElement(scope.exports.GoAdminDashboard,{visible:true,initialBusinessModules:true,onClose:()=>closed++,onOpenModule:async()=>true,moduleOverlay:shopping?React.createElement(Shopping):null});}
 const container=document.createElement('div'),root=createRoot(container);
 try{
  await React.act(()=>root.render(React.createElement(Root)));assert.equal(nativeOpen.size,1);assert.match(container.textContent,/EXISTING SHOPPING/);assert.equal(panelProps.canOpen('compras'),true);
  assert.equal(await panelProps.onOpen('compras'),true,'the real Dashboard forwards the Promise to the common press control');
  await React.act(()=>[...nativeOpen.values()][0].onRequestClose());assert.equal(closed,0);assert.equal(nativeOpen.size,1);assert.match(container.textContent,/ADMIN MODULES/);assert.doesNotMatch(container.textContent,/EXISTING SHOPPING/);
  await React.act(()=>[...nativeOpen.values()][0].onRequestClose());assert.equal(closed,1);
 }finally{await React.act(()=>root.unmount());}
});
