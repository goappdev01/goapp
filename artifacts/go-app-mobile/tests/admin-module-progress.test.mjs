import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const require=createRequire(import.meta.url),ts=require('typescript'),contract=require('./helpers/admin-module-fixture.cjs');
function load(file,imports={}){const context={exports:{},Date,Set,Map,console,require:name=>{if(name in imports)return imports[name];throw Error('Unexpected '+name);}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,context);return context.exports;}
const plain=x=>JSON.parse(JSON.stringify(x)),base=()=>plain(contract.initialAdminModuleAssessment('reservas'));

test('the single shared catalogue preserves all 24 previous modules, submodules, information and commercial metadata',()=>{
 const source=execFileSync('git',['show','64ef315e6d4e2a26b518e375e60d24e4214ad3d1:artifacts/go-app-mobile/components/empresa/GoAdminDashboard.tsx'],{encoding:'utf8'}),ast=ts.createSourceFile('admin.tsx',source,99,true,4);let value;
 for(const node of ast.statements)if(ts.isVariableStatement(node))for(const declaration of node.declarationList.declarations)if(declaration.name.getText(ast)==='MODULOS_EMPRESA_ROADMAP')value=declaration.initializer.getText(ast);
 const c={};vm.runInNewContext('catalogue='+value,c);assert.deepEqual(plain(contract.ADMIN_BUSINESS_MODULES.filter(module=>!["compras","espacios"].includes(module.key))),plain(c.catalogue));
 assert.equal(new Set(contract.ADMIN_BUSINESS_MODULES.map(module=>module.key)).size,26);
 for(const module of contract.ADMIN_BUSINESS_MODULES){const initial=contract.initialAdminModuleAssessment(module.key);assert.equal(initial.percent,null);assert.equal(initial.basis,'pending');assert.ok(contract.adminModuleAssessmentSchema.safeParse(initial).success);for(const source of contract.ADMIN_MODULE_REVIEW[module.key].sources)assert.ok(fs.existsSync('../../'+source),source);}
});
test('percentages require explicit estimated/verified basis, evidence and criteria, and never change access or commercial publication',()=>{
 for(const percent of [0,7,50,100])assert.equal(contract.adminModuleAssessmentSchema.parse({...base(),percent,basis:'estimated'}).percent,percent);
 for(const value of [{...base(),percent:7},{...base(),percent:101,basis:'estimated'},{...base(),percent:-1,basis:'estimated'},{...base(),percent:7.77,basis:'estimated'},{...base(),percent:50,basis:'verified'},{...base(),percent:7,basis:'estimated',evidence:[]},{...base(),commercialVisible:true}])assert.equal(contract.adminModuleAssessmentSchema.safeParse(value).success,false);
 const verified={...base(),percent:100,basis:'verified',state:'complete'};for(const key of contract.ADMIN_MODULE_CRITERIA)verified.criteria[key]={status:'pass',source:'test source',detail:'Criterio acreditado con evidencia concreta.'};assert.ok(contract.adminModuleAssessmentSchema.safeParse(verified).success);
 assert.equal(contract.ADMIN_BUSINESS_MODULES.find(module=>module.key==='go_proyecciones').commercial.available,false);
});
test('sorting is global descending, stable by state and name, with unknowns last and critical state retained',()=>{
 const row=(label,percent,state='development')=>({label,assessment:{...base(),percent,state,basis:percent===null?'pending':'estimated'}});
 const values=[row('Pendiente',null),row('Siete',7),row('Cero',0),row('Cien',100),row('Crítico',50,'critical'),row('Cincuenta',50)];
 const sorted=values.sort(contract.compareAdminModuleProgress);assert.deepEqual(sorted.map(row=>row.assessment.percent),[100,50,50,7,0,null]);assert.equal(sorted.find(row=>row.label==='Crítico').assessment.state,'critical');
 const tied=[row('Zeta',7),row('Alfa',7)].sort(contract.compareAdminModuleProgress);assert.deepEqual(tied.map(row=>row.label),['Alfa','Zeta']);
});
test('measured rounded perimeters draw exactly 0/7/50/100 percent from top centre clockwise; unknown never invents an arc',()=>{
 const {adminCardPerimeter}=load('components/empresa/adminProgressGeometry.ts');
 for(const width of [270,288,343,398,720])for(const height of [100,250,500])for(const percent of [0,7,50,100,null]){
  const g=adminCardPerimeter(width,height,percent),r=15;
  assert.ok(Math.abs(g.perimeter-(2*(width-2+height-2-4*r)+2*Math.PI*r))<1e-8);
  assert.ok(g.path.startsWith('M '+width/2+' 1 H '));assert.match(g.path,/A 15 15 0 0 1/);
  assert.equal(g.fraction,percent===null?null:percent/100);assert.ok(Math.abs(g.dashOffset-g.perimeter*(1-(percent??0)/100))<1e-8);
 }
 assert.equal(adminCardPerimeter(0,100,7),null);
 const source=fs.readFileSync('components/empresa/AdminProgressOutline.tsx','utf8');assert.match(source,/pointerEvents="none"/);assert.match(source,/geometry.fraction !== null && geometry.fraction > 0/);assert.match(source,/strokeLinecap="butt"/);
});

test('client transport is identity-bound, uses the existing API and preserves revision/idempotency with no local-only fallback',async()=>{
 let identity={userId:'A'},current=true,calls=[];const record={module_key:'reservas',assessment:base(),revision:0,updated_at:'2026-11-28T12:00:00Z',updated_by:null};
 const {adminModuleProgressRequest}=load('data/adminModuleProgress.ts',{'zod':require('zod'),'@workspace/api-zod':contract,'./booking':{supabaseApiRequest:async(...args)=>{calls.push(args);return args[1].method?{record}:{records:[record]};}},'@/lib/authSession':{captureAuthIdentity:async()=>identity,isAuthIdentityCurrent:async()=>current}});
 const result=await adminModuleProgressRequest('A');assert.equal(result.records.length,1);assert.equal(calls[0][0],'/supabase/admin/module-progress');assert.equal(calls[0][3],'A');
 const body={assessment:{...base(),percent:7,basis:'estimated'},expectedRevision:0,requestId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'};await adminModuleProgressRequest('A','reservas',body);assert.deepEqual(JSON.parse(calls[1][1].body),body);
 current=false;await assert.rejects(adminModuleProgressRequest('A'),/sesión/);identity={userId:'B'};const previous=calls.length;await assert.rejects(adminModuleProgressRequest('A'),/sesión/);assert.equal(calls.length,previous);
});

const home=fs.readFileSync('app/index.tsx','utf8').replace(/\r\n/g,'\n'),homeAst=ts.createSourceFile('home.tsx',home,99,true,4);let opening;
function find(node){if(ts.isVariableDeclaration(node)&&node.name.getText(homeAst)==='openAdminBusinessModule')opening=node.initializer.getText(homeAst);ts.forEachChild(node,find);}find(homeAst);
function moduleEntry({owner=false,allowed=true,current=true,refresh=async()=>true}={}){
 const calls=[],ref={current:null},busy={current:false};const c={exports:{},ADMIN_MODULE_REVIEW:contract.ADMIN_MODULE_REVIEW,adminModuleOpeningRef:busy,adminAccess:{userId:'A',allowed,checking:false,unavailable:false,isOwner:owner,refresh},goView:{isAdminView:true},captureAuthIdentity:async()=>({userId:'A'}),isAuthIdentityCurrent:async()=>current,
  handleSelectOwnerView:async(...args)=>{calls.push(['context',...args]);return true;},goDirectlyToLanding:()=>calls.push('landing'),openLandingShopping:()=>calls.push('shopping'),setMessagesOpen:()=>calls.push('messages'),openAi:listen=>calls.push(['ai',listen]),setSportsEventsOpen:()=>calls.push('sports'),setHumanityOpen:()=>calls.push('humanity'),setRutasMode:()=>calls.push('routes'),openSupportAdmin:kind=>calls.push(['support',kind]),adminModuleReturnRef:ref,setAdminModulesLandingReturn:()=>{},setAdminDashOpen:()=>calls.push('close-admin'),showToast:()=>calls.push('error')};
 vm.runInNewContext(ts.transpileModule('exports.open='+opening,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,c);return{open:c.exports.open,calls,ref,busy};
}
test('direct destinations reuse existing components and authorized context, without automatically listening, spending or activating services',async()=>{
 for(const [key,expected]of [['comunicacion','messages'],['sport','sports'],['humanity','humanity'],['rutas','routes']]){const f=moduleEntry();assert.equal(await f.open(key),true);assert.ok(f.calls.includes(expected));assert.equal(f.ref.current.userId,'A');assert.equal(f.ref.current.entered,false);}
 const ai=moduleEntry();await ai.open('ia');assert.deepEqual(plain(ai.calls[0]),['ai',false]);
 const booking=moduleEntry({owner:true});await booking.open('reservas');assert.deepEqual(plain(booking.calls[0]),['context','BUSINESS','reservas_config']);
 const support=moduleEntry({owner:true});await support.open('soporte');assert.deepEqual(plain(support.calls[0]),['support','incident']);
 for(const key of ['reservas','soporte','industry','taquillas','control_accesos']){const f=moduleEntry();assert.equal(await f.open(key),false);assert.equal(f.calls.length,0);}
 for(const options of [{allowed:false},{current:false},{refresh:async()=>false}]){const f=moduleEntry(options);assert.equal(await f.open('ia'),false);assert.equal(f.calls.length,0);}
 assert.match(home,/if \(!entry.entered \|\| adminAccess.checking\) return/);assert.match(home,/adminModuleReturnRef.current = null;\n\s*setAdminModulesLandingReturn\(false\)/);
});
