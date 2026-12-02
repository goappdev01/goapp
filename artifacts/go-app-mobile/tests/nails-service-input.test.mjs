import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
const require=createRequire(path.join(process.cwd(),'package.json')),ts=require('typescript');
const plain=value=>JSON.parse(JSON.stringify(value));
function loadPure(file,imports={}){
  const exports={},compiled=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(compiled,{exports,require:key=>imports[key]});return exports;
}
const parser=loadPure('data/nailsServiceInput.ts');
const cases=[
  ['45','18,50',45,18.5],['30','18.50',30,18.5],['1','0',1,0],['90','0,00',90,0],[' 75 ',' 38 ',75,38],
  ['','18,50',undefined,18.5],['0','18,50',undefined,18.5],['-1','18,50',undefined,18.5],
  ['1.5','18,50',undefined,18.5],['1e2','18,50',undefined,18.5],['abc','18,50',undefined,18.5],
  ['45','',45,undefined],['45','18,',45,undefined],['45','18,50x',45,undefined],['45','-2',45,undefined],['45','1.000,50',45,undefined],
];
for(const [duration,price,expectedDuration,expectedPrice] of cases)test('manual Uñas parses complete input '+JSON.stringify([duration,price]),()=>{
  assert.equal(parser.parseNailsDurationInput(duration),expectedDuration);assert.equal(parser.parseNailsPriceInput(price),expectedPrice);
  const values=parser.nailsServiceInputValues({duration:999,price:999,durationInput:duration,priceInput:price});
  assert.equal(values.duration,expectedDuration);assert.equal(values.price,expectedPrice);
  assert.equal(values.invalid,expectedDuration===undefined?'duration':expectedPrice===undefined?'price':undefined);
});
async function wizardFixture(){
  const source=readFileSync('tests/business-demo.test.mjs','utf8'),ast=ts.createSourceFile('fixture.mjs',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  let declarations=ast.statements.filter(node=>ts.isVariableStatement(node)||ts.isFunctionDeclaration(node)||ts.isClassDeclaration(node)).map(node=>node.getText(ast)).join('\n');
  declarations=declarations.replace('if (key === "./CalendarExceptionsSection")','if (key === "./BookingDiscountSection") return { BookingDiscountSection: () => null };\n        if (key === "./CalendarExceptionsSection")');
  const publication=await import('./helpers/module-publication-fixture.mjs');
  const scope={assert,console,Date,Set,Map,Promise,Error,process,setImmediate,createRequire,path,vm,readFileSync,...publication};
  vm.runInNewContext(declarations+'\nglobalThis.fixture={dataFixture,configurationUI,button,component,nodes,text,turn};',scope);return scope.fixture;
}
const h=await wizardFixture();
async function form({subId='unas',services=[]}={}){
  const f=h.dataFixture();await f.store.updateConfig({sectorId:'belleza',subId,businessName:'Servicios de prueba',services});
  const ui=h.configurationUI(f,3),{step,page}=ui.enterStep('StepServicios');
  const input=(kind,index=0)=>h.nodes(page()).find(node=>node.props.testID==='service-'+kind+'-'+index);
  const change=async(kind,value,index=0)=>{input(kind,index).props.onChangeText(value);await h.turn();page();};
  const flush=()=>step.props.saveRef.current();
  return {f,ui,step,page,input,change,flush};
}
const oldService={name:'Servicio conservado',duration:45,price:18.5,capacity:1,description:'Descripción conservada'};
const persisted=f=>plain(f.store.getSnapshot().config.services);

test('new Uñas fields start blank and a named incomplete service cannot save or advance; a full comma price persists exactly',async()=>{
  const v=await form();assert.equal(v.input('duration').props.value,'');assert.equal(v.input('price').props.value,'');
  assert.equal(v.input('duration').props.placeholder,'Duración');assert.equal(v.input('price').props.placeholder,'Precio');
  const writes=v.f.writes.length;
  await v.change('name','Manicura introducida');assert.deepEqual(persisted(v.f),[]);assert.equal(v.f.writes.length,writes);
  await assert.rejects(v.flush(),/duración.*enteros/i);
  h.button(v.ui.render(),'biz_next').props.onPress();await h.turn();assert.ok(h.component(v.ui.render(),'StepServicios'));assert.equal(v.f.store.getSnapshot().config.completedSteps.includes(3),false);
  await v.change('duration','45');await assert.rejects(v.flush(),/precio.*0/i);assert.deepEqual(persisted(v.f),[]);
  await v.change('price','18,50');await v.flush();await h.turn();
  const [saved]=persisted(v.f);assert.equal(saved.duration,45);assert.equal(saved.price,18.5);assert.equal(saved.name,'Manicura introducida');
  assert.equal('priceInput' in saved,false);assert.equal('durationInput' in saved,false);
  h.button(v.ui.render(),'biz_next').props.onPress();await h.turn();assert.ok(h.component(v.ui.render(),'StepEspacios'));
});
test('a free Uñas service is not saved until 0 is explicitly typed, including the unchanged numeric-signature case',async()=>{
  const v=await form();await v.change('name','Servicio gratuito confirmado');await v.change('duration','30');
  assert.deepEqual(persisted(v.f),[]);await assert.rejects(v.flush(),/precio.*0/i);
  await v.change('price','0');await v.flush();await h.turn();
  assert.equal(v.input('price').props.value,'0');assert.equal(persisted(v.f)[0].price,0);assert.equal(persisted(v.f)[0].duration,30);
});
test('clearing an existing Uñas price or duration keeps the confirmed service and reports validation without throwing on keystrokes',async()=>{
  const v=await form({services:[oldService]}),before=persisted(v.f),writes=v.f.writes.length;
  assert.equal(v.input('price').props.value,'18.5');assert.equal(v.input('duration').props.value,'45');
  await v.change('price','');assert.deepEqual(persisted(v.f),before);await assert.rejects(v.flush(),/precio/i);
  assert.equal(v.input('price').props.value,'');assert.equal(v.f.writes.length,writes);
  assert.doesNotThrow(()=>v.input('price').props.onChangeText('18,50abc'));await h.turn();assert.deepEqual(persisted(v.f),before);
  await v.change('price','18,50');await v.change('duration','');await assert.rejects(v.flush(),/duración/i);
  assert.deepEqual(persisted(v.f),before);assert.equal(v.input('duration').props.value,'');
  await v.change('duration','45');await v.flush();assert.deepEqual(persisted(v.f),before);
});
test('adding a Uñas service gives it blank inputs and does not delete the previously saved service',async()=>{
  const v=await form({services:[oldService]}),before=persisted(v.f);
  h.button(v.page(),'biz_add_service_btn').props.onPress();await h.turn();
  assert.equal(v.input('duration',1).props.value,'');assert.equal(v.input('price',1).props.value,'');
  await v.change('name','Servicio nuevo incompleto',1);await assert.rejects(v.flush(),/duración/i);assert.deepEqual(persisted(v.f),before);
});
test('reviewed valid imported Uñas services hydrate with explicit numeric values and require no retyping',async()=>{
  const v=await form(),sheet=h.component(v.page(),'GoOcrImportSheet');
  await sheet.props.onImport([{name:'Servicio importado revisado',duration:55,price:18.5,capacity:1,kind:'service'}]);await h.turn();
  assert.equal(persisted(v.f)[0].name,'Servicio importado revisado');v.page();await h.turn();v.page();
  assert.equal(v.input('duration').props.value,'55');assert.equal(v.input('price').props.value,'18.5');
  await v.flush();assert.equal(persisted(v.f)[0].duration,55);assert.equal(persisted(v.f)[0].price,18.5);
});
test('a late acknowledgement cannot replace a newer incomplete Uñas name/price draft',async()=>{
  const v=await form({services:[oldService]}),update=v.f.store.updateConfig;let release;
  const gate=new Promise(resolve=>release=resolve);
  v.f.store.updateConfig=async patch=>{if(patch.services)await gate;return update(patch);};
  await v.change('price','21');await v.change('price','');await v.change('name','Nombre pendiente conservado');
  release();await h.turn();v.page();
  assert.equal(v.input('name').props.value,'Nombre pendiente conservado');assert.equal(v.input('price').props.value,'');
  assert.equal(persisted(v.f)[0].name,oldService.name);assert.equal(persisted(v.f)[0].price,21);
  const before=persisted(v.f);await assert.rejects(v.flush(),/precio/i);assert.deepEqual(persisted(v.f),before);
});
test('non-Uñas activities keep their existing 30-minute and zero-price manual defaults',async()=>{
  const v=await form({subId:'masajes'});assert.equal(v.input('duration').props.value,'30');assert.equal(v.input('price').props.value,'');assert.equal(v.input('price').props.placeholder,'0');
  await v.change('name','Servicio de otro sector');await v.flush();
  assert.equal(persisted(v.f)[0].duration,30);assert.equal(persisted(v.f)[0].price,0);
});
