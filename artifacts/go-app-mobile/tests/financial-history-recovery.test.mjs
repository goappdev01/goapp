import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {financialModel as model} from './helpers/financial-model.mjs';

const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,modules){
  const scope={exports:{},Date,Intl,console,require:name=>{if(name in modules)return modules[name];throw Error('Unexpected import '+name);}};
  vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,scope);
  return scope.exports;
}
const calc=load('data/financialRevenueCalculator.ts',{'@workspace/api-zod':model});
const demo=load('data/financialDemo.ts',{'@workspace/api-zod':model,'./financialRevenueCalculator':calc});
const tools=load('data/financialCalculatorTools.ts',{'@workspace/api-zod':model,'./financialRevenueCalculator':calc});
const plain=value=>JSON.parse(JSON.stringify(value));
const row=(doc,activity='go_peluquerias',country='ES',scenario='REAL')=>calc.revenueCalculatorRows(doc,scenario).find(item=>item.activityId===activity&&item.countryCode===country);

// Entirely synthetic fixtures exercise recovery mechanics; these are NOT recovered census figures.
function fixture(){
  const doc=demo.createFinancialDemoDocument(2026);
  doc.sources=[{id:'fixture-reference',organization:'SYNTHETIC TEST ONLY',url:'https://example.invalid/original',consultedOn:'2026-10-20',verification:'NO_VERIFICADO',notes:'Not historical evidence'}];
  for(const [countryIndex,country] of doc.countries.entries())for(const [activityIndex,activity] of doc.activities.slice(0,3).entries()){
    doc.markets.push({activityId:activity.id,countryCode:country.code,referenceYear:2024,companies:1000+countryIndex*10+activityIndex,unit:'empresa',sourceId:'fixture-reference',updatedOn:'2026-10-21',verification:'NO_VERIFICADO',notes:'SYNTHETIC TEST ONLY'});
  }
  return doc;
}
function store(storage){return load('data/financialDemoStore.ts',{
  '@react-native-async-storage/async-storage':{__esModule:true,default:storage},'@workspace/api-zod':model,'./financialDemo':demo,'./financialRevenueCalculator':calc,
});}
function compact(initial){
  let state=initial,cursor=0;const slots=[];
  const react={createElement:(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)}),useMemo:fn=>fn(),useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next;}];}};
  const screen=load('components/financial/FinancialSimpleDemoTable.tsx',{
    react:{...react,default:react},'react-native':{...Object.fromEntries(['View','Text','ScrollView','TextInput','TouchableOpacity'].map(name=>[name,name])),StyleSheet:{create:value=>value},Keyboard:{dismiss(){}},useWindowDimensions:()=>({width:390,height:844})},
    '@/data/financialCalculatorTools':tools,'@/data/financialDemo':demo,'@/data/financialRevenueCalculator':calc,'@/components/ui/GoNavigationRail':{GO_NAVIGATION_OVERLAY_CLEARANCE:104},
    './FinancialUI':{FinanceChoice:'Choice',FinanceMultiChoice:'MultiChoice',FinanceNumber:'Number',FinanceTable:'Table',financeStyles:{},financialCount:value=>value==null?'Sin dato':String(value),financialMoney:value=>value==null?'Sin dato':value+' EUR'},
  }).FinancialSimpleDemoTable;
  const walk=node=>!node||typeof node!=='object'?[]:[node,...node.children.flatMap(walk)];
  const all=()=>{cursor=0;return walk(screen({state,update:fn=>{state=fn(state);}}));};
  return {get state(){return state;},all,find(predicate){const node=all().find(predicate);assert.ok(node,'visible calculator control');return node;}};
}

test('recovered catalogue honestly contains zero of 58; every fresh country/activity starts without an invented count',()=>{
  assert.equal(calc.CALCULATOR_HISTORICAL_MARKETS.length,0);
  const doc=demo.createFinancialDemoDocument(2026),rows=calc.revenueCalculatorRows(doc,'REAL');
  assert.equal(rows.length,100);assert.equal(doc.countries.length,20);assert.equal(doc.activities.length,5);
  for(const item of rows){assert.equal(item.market,null);assert.equal(item.marketOrigin,'missing');assert.equal(item.marketReference,null);assert.equal(item.annual,null);}
});

test('every reference pair preloads exactly its original quantity, year, source and update date; selection does not mutate facts',()=>{
  const doc=fixture(),before=JSON.stringify(doc);
  for(const market of doc.markets){
    const item=row(doc,market.activityId,market.countryCode);
    assert.equal(item.market,market.companies);assert.equal(item.marketOrigin,'historical');
    assert.deepEqual(plain(item.marketReference),{...market,source:doc.sources[0]});
  }
  assert.equal(JSON.stringify(doc),before);
  assert.equal(row(doc,'go_unas').market,null);
  const next={...doc,markets:[...doc.markets,{...doc.markets.find(m=>m.countryCode==='ES'&&m.activityId==='go_peluquerias'),companies:2000,referenceYear:2025}]};
  assert.equal(row(next).market,2000);assert.equal(row(next).marketReference.referenceYear,2025);
});

test('personal corrections, including zero, are scoped to a pair/scenario; reset restores the original reference',()=>{
  const original=fixture(),before=JSON.stringify(original),facts=JSON.stringify([original.markets,original.sources]);
  let doc=demo.updateFinancialDemoMarket(original,'go_peluquerias','ES',60000);
  assert.equal(row(doc).market,60000);assert.equal(row(doc).marketOrigin,'manual');
  assert.equal(row(doc).marketReference.companies,row(original).market);
  assert.equal(row(doc,'go_peluquerias','ES','PESIMISTA').market,row(original).market);
  assert.equal(row(doc,'go_restaurantes').market,row(original,'go_restaurantes').market);
  assert.equal(row(doc,'go_peluquerias','FR').market,row(original,'go_peluquerias','FR').market);
  doc=demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',25000,'OPTIMISTA');
  doc=demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',0);
  assert.equal(row(doc).market,0);assert.equal(row(doc).marketOrigin,'manual');
  doc=demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',null);
  assert.equal(row(doc).market,row(original).market);assert.equal(row(doc).marketOrigin,'historical');
  assert.equal(row(doc,'go_peluquerias','ES','OPTIMISTA').market,25000);
  assert.equal(JSON.stringify([doc.markets,doc.sources]),facts);assert.equal(JSON.stringify(original),before);
});

test('effective manual count drives the existing rounding/fee engine and clearing keeps adjustments, references and other scenarios',()=>{
  let doc=fixture();doc=demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',60683);
  doc=calc.applyRevenueCalculatorInputs(doc,['ES'],['go_peluquerias'],'REAL',{share:10,fee:49});
  doc=calc.applyRevenueCalculatorInputs(doc,['ES'],['go_peluquerias'],'PESIMISTA',{share:2,fee:10});
  assert.deepEqual([row(doc).companies,row(doc).monthly,row(doc).annual],[6068,297332,3567984]);
  const untouched=plain(doc.assumptions.filter(a=>a.scenario!=='REAL'));
  const h=compact({doc,countryCode:'ES',activityId:'go_peluquerias'});
  h.find(node=>node.props.accessibilityLabel==='LIMPIAR').props.onPress();doc=h.state.doc;
  assert.equal(row(doc).market,60683);assert.equal(row(doc).monthly,0);assert.equal(row(doc).annual,0);
  assert.deepEqual(plain(doc.assumptions.filter(a=>a.scenario!=='REAL')),untouched);
  assert.ok(row(doc).marketReference.companies>0);
});

test('the visible active-pair controls preload references, show provenance, calculate personal inputs and restore the reference',()=>{
  const doc=fixture(),h=compact({doc,countryCode:'ES',activityId:'go_peluquerias',selectedCountryCodes:['ES','FR'],selectedActivityIds:['go_peluquerias','go_restaurantes']});
  const input=()=>h.find(n=>n.props.label==='Empresas existentes');
  assert.equal(input().props.value,row(doc).market);
  assert.ok(h.all().some(n=>n.children.some(text=>typeof text==='string'&&text.includes('SYNTHETIC TEST ONLY'))));
  assert.ok(h.all().some(n=>n.children.some(text=>typeof text==='string'&&text.includes('2026-10-20'))));
  input().props.onChange(60000);
  h.find(n=>n.props.label==='Captación (%)').props.onChange(5);
  h.find(n=>n.props.label==='Cuota mensual (€)').props.onChange(100);
  h.find(n=>n.props.accessibilityLabel==='CALCULAR').props.onPress();
  assert.equal(row(h.state.doc).monthly,300000);
  assert.ok(h.all().some(n=>n.children.includes('Ajuste personal · solo este escenario')));
  const oldPairCallback=input().props.onChange;
  h.find(n=>n.props.label==='Editar país').props.onChange('FR');
  assert.equal(input().props.value,row(doc,'go_peluquerias','FR').market);
  oldPairCallback(65000);
  assert.equal(row(h.state.doc).market,65000,'late keyboard callback targets its original pair');
  assert.equal(row(h.state.doc,'go_peluquerias','FR').market,row(doc,'go_peluquerias','FR').market);
  h.find(n=>n.props.label==='Editar país').props.onChange('ES');
  h.find(n=>n.props.accessibilityLabel==='Restablecer referencia histórica').props.onPress();
  assert.equal(input().props.value,row(doc).market);
  assert.equal(row(h.state.doc).marketOrigin,'historical');
  assert.deepEqual(plain(h.state.doc.markets),plain(doc.markets));
});

test('restoring an unrecorded pair visibly returns to Sin dato',()=>{
  const h=compact({doc:demo.createFinancialDemoDocument(2026),countryCode:'ES',activityId:'go_peluquerias'});
  h.find(n=>n.props.label==='Empresas existentes').props.onChange(123);
  h.find(n=>n.props.accessibilityLabel==='Restablecer Sin dato').props.onPress();
  const input=h.find(n=>n.props.label==='Empresas existentes');assert.equal(input.props.value,null);assert.equal(input.props.placeholder,'Sin dato');
});

test('CALCULAR rejects invalid or blank displayed drafts until corrected; LIMPIAR replaces drafts with visible zeros',()=>{
  const h=compact({doc:fixture(),countryCode:'ES',activityId:'go_peluquerias'});
  h.find(n=>n.props.label==='Empresas existentes').props.onChange(NaN);
  h.find(n=>n.props.accessibilityLabel==='CALCULAR').props.onPress();
  assert.ok(h.all().some(n=>n.props.accessibilityRole==='alert'&&n.children.join('').includes('cantidad entera')));
  assert.ok(!h.all().some(n=>n.children.includes('Cálculo actualizado.')));
  h.find(n=>n.props.label==='Empresas existentes').props.onChange(60000);
  h.find(n=>n.props.label==='Captación (%)').props.onChange(101);
  h.find(n=>n.props.label==='Cuota mensual (€)').props.onChange(100);
  h.find(n=>n.props.accessibilityLabel==='CALCULAR').props.onPress();
  assert.ok(h.all().some(n=>n.props.accessibilityRole==='alert'&&n.children.join('').includes('entre 0 y 100')));
  h.find(n=>n.props.label==='Captación (%)').props.onChange(5);
  h.find(n=>n.props.accessibilityLabel==='CALCULAR').props.onPress();
  assert.ok(h.all().some(n=>n.children.includes('Cálculo actualizado.')));
  h.find(n=>n.props.label==='Empresas existentes').props.onChange(null);
  h.find(n=>n.props.accessibilityLabel==='CALCULAR').props.onPress();
  assert.ok(h.all().some(n=>n.props.accessibilityRole==='alert'&&n.children.join('').includes('Introduce una cantidad')));
  h.find(n=>n.props.accessibilityLabel==='LIMPIAR').props.onPress();
  assert.equal(h.find(n=>n.props.label==='Captación (%)').props.value,0);
  assert.equal(h.find(n=>n.props.label==='Cuota mensual (€)').props.value,0);
  assert.equal(h.find(n=>n.props.label==='Empresas existentes').props.value,60000);
});

test('unknown references can be filled, corrected and restored to Sin dato without inventing a census',()=>{
  let doc=demo.createFinancialDemoDocument(2026);
  for(const invalid of [NaN,Infinity,-1,1.5,1e12+1])assert.equal(demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',invalid),doc);
  doc=demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',1234);
  doc=demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',2345);
  assert.equal(row(doc).market,2345);assert.equal(row(doc).marketReference,null);
  doc=demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',null);
  assert.equal(row(doc).market,null);assert.equal(row(doc).marketOrigin,'missing');assert.equal(doc.markets.length,0);
});

test('fresh storage modules preserve reference provenance, corrections, selected pairs and custom activities per user',async()=>{
  const records=new Map(),storage={getItem:async key=>records.get(key)??null,setItem:async(key,value)=>{records.set(key,value);}};
  let doc=tools.saveCalculatorActivity(fixture(),{name:'Actividad personal de prueba',unit:'empresa',enabled:true});
  const id=doc.activities.at(-1).id;
  doc=demo.updateFinancialDemoMarket(doc,id,'FR',450);doc=demo.updateFinancialDemoMarket(doc,'go_restaurantes','ES',60000);
  const facts=JSON.stringify(doc.markets);
  await store(storage).saveFinancialDemo('owner-a',{doc,countryCode:'FR',activityId:id,selectedCountryCodes:['ES','FR'],selectedActivityIds:[id,'go_restaurantes']});
  const restored=(await store(storage).loadFinancialDemo('owner-a')).state;
  assert.equal(row(restored.doc,id,'FR').market,450);assert.equal(row(restored.doc,'go_restaurantes').market,60000);
  assert.equal(JSON.stringify(restored.doc.markets),facts);assert.deepEqual(plain(restored.selectedCountryCodes),['ES','FR']);
  assert.equal((await store(storage).loadFinancialDemo('owner-b')).state.doc.activities.some(a=>a.id===id),false);
  const reset=demo.updateFinancialDemoMarket(restored.doc,'go_restaurantes','ES',null);
  await store(storage).saveFinancialDemo('owner-a',{...restored,doc:reset});
  assert.equal(row((await store(storage).loadFinancialDemo('owner-a')).state.doc,'go_restaurantes').marketOrigin,'historical');
});

test('legacy local counts migrate once to REAL hypotheses; synthetic rows disappear and existing personal work survives',async()=>{
  let doc=tools.saveCalculatorActivity(fixture(),{name:'Legacy custom',unit:'empresa',enabled:true});
  const customId=doc.activities.at(-1).id;
  for(const sourceId of ['go_demo_local','go_demo_synthetic'])doc.sources.push({...doc.sources[0],id:sourceId});
  const base=doc.markets.find(m=>m.countryCode==='ES'&&m.activityId==='go_peluquerias');
  doc.markets.push({...base,sourceId:'go_demo_local',companies:46086,referenceYear:2026}); // Manual input may equal the old example.
  doc.markets.push({...base,activityId:customId,sourceId:'go_demo_local',companies:60000,referenceYear:2026});
  doc.markets.push({...base,countryCode:'FR',sourceId:'go_demo_synthetic',companies:46086,referenceYear:2026});
  doc=demo.updateFinancialDemoMarket(doc,'go_peluquerias','ES',777,'PESIMISTA');
  const records=new Map([['go_finance_demo_v1:legacy',JSON.stringify({version:1,state:{doc,countryCode:'ES',activityId:customId}})]]);
  const storage={getItem:async key=>records.get(key)??null,setItem:async(key,value)=>{records.set(key,value);}};
  const loaded=await store(storage).loadFinancialDemo('legacy');assert.equal(loaded.unsaved,true);
  assert.equal(row(loaded.state.doc).market,46086);assert.equal(row(loaded.state.doc).marketOrigin,'manual');
  assert.equal(row(loaded.state.doc,customId).market,60000);
  assert.equal(row(loaded.state.doc,'go_peluquerias','ES','PESIMISTA').market,777);
  assert.equal(row(loaded.state.doc,'go_peluquerias','FR').marketOrigin,'historical','fictitious latest row cannot hide original reference');
  assert.equal(loaded.state.doc.markets.length,60,'only the synthetic fixture references remain');
  assert.deepEqual(plain(demo.normalizeFinancialDemoDocument(loaded.state.doc)),plain(loaded.state.doc));
  await store(storage).saveFinancialDemo('legacy',loaded.state);
  assert.equal((await store(storage).loadFinancialDemo('legacy')).unsaved,false);
});

test('queued local corrections serialize and restart with the latest effective count',async()=>{
  let release,started;const gate=new Promise(resolve=>{release=resolve;}),began=new Promise(resolve=>{started=resolve;}),records=new Map();
  let writes=0;
  const storage={getItem:async key=>records.get(key)??null,setItem:async(key,value)=>{if(++writes===1){started();await gate;}records.set(key,value);}};
  const session=store(storage),original={doc:fixture(),countryCode:'ES',activityId:'go_peluquerias'};
  const first=session.saveFinancialDemo('queued',{...original,doc:demo.updateFinancialDemoMarket(original.doc,original.activityId,'ES',100)});
  await began;
  const second=session.saveFinancialDemo('queued',{...original,doc:demo.updateFinancialDemoMarket(original.doc,original.activityId,'ES',200)});
  release();await Promise.all([first,second]);
  assert.equal(row((await store(storage).loadFinancialDemo('queued')).state.doc).market,200);
  assert.equal(writes,2);
});
