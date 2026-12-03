import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
const ts=createRequire(import.meta.url)("typescript");
const compile=file=>ts.transpileModule(readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
function module(file,imports={}){const exports={};vm.runInNewContext(compile(file),{exports,require:key=>{if(key in imports)return imports[key];throw Error("Unexpected dependency "+key);},Date,Intl,Set,Map});return exports;}
const storeAPI=module("data/businessDemoStore.ts"),catalogAPI=module("data/businessDemoCatalog.ts",{"./businessDemoStore":storeAPI});
const initial={businessName:"",address:"",cartaUrl:"",sectorId:null,subId:null,plantillaItems:[],activeDays:[],openFrom:"09:00",openTo:"20:00",daySchedules:{},services:[],paymentPolicy:0,approvalPolicy:0,cancelPolicy:0,bookingEnabled:false,completedSteps:[],paymentMethod:null,isBusinessActive:false};
const turn=async()=>{for(let i=0;i<12;i++)await new Promise(resolve=>setImmediate(resolve));};
function fixture(copy = async () => true){let cursor=0,open=true,lang="es",authorized=true;const slots=[],memory=new Map(),shares=[],alerts=[],copies=[];
 const catalog=catalogAPI.createBusinessDemoCatalog({ownerUserId:"11111111-1111-4111-8111-111111111111",initialConfig:initial,canUse:()=>authorized,storage:{getItem:async key=>memory.get(key)??null,setItem:async(key,value)=>memory.set(key,value)}});
 const React={createElement:(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)}),useState:initial=>{const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],value=>slots[i]=typeof value==='function'?value(slots[i]):value];},useRef:value=>React.useState(()=>({current:value}))[0]};
 const native={Text:'Text',TextInput:'TextInput',ScrollView:'ScrollView',View:'View',TouchableOpacity:'TouchableOpacity',Share:{share:async value=>shares.push(value)},Alert:{alert:(...args)=>alerts.push(args)}};
 const {DemoCompanyManager}=module("components/empresa/DemoCompanyManager.tsx",{react:{default:React,...React},'react-native':native,'expo-clipboard':{setStringAsync:async value=>{copies.push(value);return await copy(value);}},'@/contexts/OwnerBusinessDemoContext':{useOwnerBusinessDemo:()=>authorized?{catalog,demo:catalog.getSelectedStore()}:{}},'@/contexts/LanguageContext':{useLanguage:()=>({lang})}});
 return{catalog,shares,alerts,copies,memory,setLang:value=>lang=value,setAuthorized:value=>authorized=value,render:()=>{cursor=0;return DemoCompanyManager({open,onOpenChange:value=>open=value});}};
}
const nodes=tree=>!tree||typeof tree!=='object'?[]:[tree,...(tree.children??[]).flatMap(nodes)];
const byID=(tree,id)=>nodes(tree).find(node=>node.props.testID===id);
const content=tree=>typeof tree==='string'?tree:(tree?.children??[]).map(content).join(' ');
const button=(tree,label)=>nodes(tree).find(node=>node.type==='TouchableOpacity'&&content(node)===label);
test('actual manager creates a preset company once even with two immediate taps, then selects the previous company',async()=>{const f=fixture();let tree=f.render();button(tree,'GO PELUQUERÍA').props.onPress();tree=f.render();assert.equal(nodes(tree).find(n=>n.type==='TextInput').props.value,'GO PELUQUERÍA');const create=byID(tree,'demo-company-create');create.props.onPress();create.props.onPress();await turn();assert.equal(f.catalog.getCompanies().length,2);assert.equal(f.catalog.getSelectedStore().getSnapshot().config.businessName,'GO PELUQUERÍA');tree=f.render();byID(tree,'demo-company-legacy').props.onPress();await turn();assert.equal(f.catalog.getSelectedId(),'legacy');});
test('actual archive confirmation removes only the selected DEMO from active lists and recovery returns its saved data',async()=>{const f=fixture();await f.catalog.create('Recover');const id=f.catalog.getSelectedId();await f.catalog.getSelectedStore().updateConfig({address:'Ficticia'});let tree=f.render();const row=nodes(tree).find(n=>n.type==='View'&&n.props.key===id);button(row,'Archivar empresa').props.onPress();f.alerts.at(-1)[2].find(action=>action.onPress).onPress();await turn();assert.equal(f.catalog.getCompanies().find(c=>c.id===id).archived,true);tree=f.render();byID(tree,'demo-company-'+id).props.onPress();await turn();assert.equal(f.catalog.getSelectedStore().getSnapshot().config.address,'Ficticia');});
test('backup export uses the native share action and UI stays hidden without current owner authority',async()=>{const f=fixture();await f.catalog.create('Backup');byID(f.render(),'demo-company-backup').props.onPress();await turn();assert.equal(JSON.parse(f.shares[0].message).format,'go-demo-backup');assert.equal(f.alerts.length,0);f.setAuthorized(false);assert.equal(f.render(),null);});
test('changing interface language keeps company names and IDs intact',async()=>{const f=fixture();await f.catalog.create('GO PELUQUERÍA');const id=f.catalog.getSelectedId();f.setLang('en');const tree=f.render();assert.ok(content(tree).includes('Create DEMO company'));assert.ok(content(tree).includes('GO PELUQUERÍA'));assert.equal(f.catalog.getSelectedId(),id);});

test('copy preserves the complete backup byte for byte without writing company data',async()=>{
 const f=fixture();await f.catalog.create('GO PELUQUERÍA');const store=f.catalog.getSelectedStore();
 await store.updateConfig({address:'Dirección ficticia · áéíóú',services:[{name:'Corte DEMO',duration:30,price:12}],plantillaItems:[{id:'post',label:'Profesional',count:1,staffNames:['Profesional ficticio']}],activeDays:[0],openFrom:'09:00',openTo:'18:00'});
 await store.saveFloorPlan({id:store.planId,businessId:store.businessId,updatedAt:1,elements:Array.from({length:4},(_,i)=>({id:'space-'+i,type:'silla',label:'Raul '+(i+1)+' GO PRUEBA',x:10+i*100,y:20,width:90,height:52,capacity:1,status:'disponible',reservable:true}))});
 await store.saveReservations(store.planId,[{id:'test-reservation',planId:store.planId,elementId:'space-0',customerName:'Cliente ficticio',dateISO:'2030-01-07',date:'Prueba',time:'12:00',status:'pendiente',createdAt:1}]);
 await f.catalog.create('GO RESTAURANTE');await f.catalog.getSelectedStore().updateConfig({address:'Otra dirección ficticia'});
 const expected=await f.catalog.exportBackup(),before=Array.from(f.memory);byID(f.render(),'demo-company-copy-backup').props.onPress();await turn();
 assert.deepEqual(f.copies,[expected]);assert.deepEqual(Array.from(f.memory),before);assert.equal(f.shares.length,0);
 const backup=JSON.parse(f.copies[0]),company=backup.companies.find(record=>record.company.name==='GO PELUQUERÍA');
 assert.equal(backup.format,'go-demo-backup');assert.equal(backup.companies.length,3);assert.equal(company.data.config.services[0].name,'Corte DEMO');
 assert.equal(company.data.plan.elements.length,4);assert.equal(company.data.plan.elements[3].x,310);assert.equal(company.data.reservations[0].id,'test-reservation');
 assert.doesNotMatch(f.copies[0],/access_token|refresh_token|password|service_role/);assert.equal(f.alerts.length,1);assert.equal(f.alerts[0][0],'Copia copiada');
});

test('confirmation waits for clipboard completion and repeated taps copy only once',async()=>{
 let complete;const pending=new Promise(resolve=>complete=resolve),f=fixture(()=>pending);await f.catalog.create('Pending');
 const control=byID(f.render(),'demo-company-copy-backup');control.props.onPress();control.props.onPress();await turn();
 assert.equal(f.copies.length,1);assert.equal(f.alerts.length,0);assert.equal(byID(f.render(),'demo-company-copy-backup').props.disabled,true);
 complete(true);await turn();assert.equal(f.alerts.length,1);assert.equal(f.alerts[0][0],'Copia copiada');assert.equal(byID(f.render(),'demo-company-copy-backup').props.disabled,false);
});

test('clipboard rejection or false result never reports success and permits retry',async()=>{
 for(const outcome of [false,new Error('Fallo ficticio de portapapeles')]){
  let retry=false;const f=fixture(async()=>{if(retry)return true;if(outcome instanceof Error)throw outcome;return outcome;});await f.catalog.create('Keep');
  const before=Array.from(f.memory);byID(f.render(),'demo-company-copy-backup').props.onPress();await turn();
  assert.equal(f.alerts.length,1);assert.equal(f.alerts[0][0],'DEMO');assert.deepEqual(Array.from(f.memory),before);assert.equal(byID(f.render(),'demo-company-copy-backup').props.disabled,false);
  retry=true;byID(f.render(),'demo-company-copy-backup').props.onPress();await turn();assert.equal(f.alerts.at(-1)[0],'Copia copiada');assert.deepEqual(Array.from(f.memory),before);
 }
});
