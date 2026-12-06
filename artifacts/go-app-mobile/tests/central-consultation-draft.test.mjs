import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(path.join(process.cwd(),'package.json'));
const ts=require('typescript');
const sessionListeners=new Set();
const draftModule=(()=>{
  const context={exports:{},Date,Map,Math,require:name=>{
    if(name==='./sessionEvents')return {onSessionChanged:listener=>sessionListeners.add(listener)};
    throw Error('Unexpected import '+name);
  }};
  const file='lib/centralConsultationDraft.ts',source=fs.readFileSync(file,'utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,alwaysStrict:false}}).outputText;
  vm.runInNewContext(code,context,{filename:file});return context.exports;
})();
const plain=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
const notifySessionChanged=()=>{for(const listener of sessionListeners)listener();};

test('spaces prefill is scoped to account and explicit workspace and consumed only once',()=>{
 const store=draftModule.createCentralConsultationDraftStore(()=>1000);
 const key=store.stage('owner','  Consulta privada  ');
 assert.equal(store.take('other',{spaceWorkspace:true}),undefined);
 assert.equal(store.take('owner',{}),undefined);
 assert.equal(store.take('owner',{spaceIncidentId:'incident'}),undefined);
 assert.deepEqual(plain(store.take('owner',{spaceWorkspace:true})),{key,text:'Consulta privada'});
 assert.equal(store.take('owner',{spaceWorkspace:true}),undefined);
});

test('incident prefill requires the exact incident even inside the same workspace',()=>{
 const store=draftModule.createCentralConsultationDraftStore();
 store.stage('owner','Incidencia concreta','incident-1');
 assert.equal(store.take('owner',{spaceWorkspace:true}),undefined);
 assert.equal(store.take('owner',{spaceIncidentId:'incident-2'}),undefined);
 assert.equal(store.take('owner',{spaceIncidentId:'incident-1'}).text,'Incidencia concreta');
});

test('draft expires after five minutes and a new stage replaces the pending request for that account',()=>{
 let now=1000;const store=draftModule.createCentralConsultationDraftStore(()=>now);
 const first=store.stage('owner','Primera');const second=store.stage('owner','Segunda');assert.ok(second>first);
 assert.equal(store.take('owner',{spaceWorkspace:true}).text,'Segunda');
 store.stage('owner','Caducada');now+=draftModule.CENTRAL_CONSULTATION_DRAFT_TTL;
 assert.equal(store.take('owner',{spaceWorkspace:true}),undefined);
});

test('session identity change discards pending text without exposing or persisting it',()=>{
 draftModule.stageCentralConsultationDraft('owner','Texto privado temporal');
 notifySessionChanged();
 assert.equal(draftModule.takeCentralConsultationDraft('owner',{spaceWorkspace:true}),undefined);
});

test('invalid or oversized requests are rejected and prefill has no executable payload',()=>{
 const store=draftModule.createCentralConsultationDraftStore();
 for(const args of [['','Hello'],['owner',''],['owner','x'.repeat(4001)],['owner','Hello','../other']])assert.throws(()=>store.stage(...args));
 store.stage('owner','El usuario revisará y enviará la consulta');
 assert.deepEqual(Object.keys(store.take('owner',{spaceWorkspace:true})).sort(),['key','text']);
});

test('preventive consultation draft is one-shot, account-scoped, expires and never doubles as execution consent',()=>{
 let now=1000;const store=draftModule.createCentralConsultationDraftStore(()=>now);
 const key=store.stagePreventive('owner','Conflicto horario comprobado; sugiere alternativas sin cambiar la agenda.');
 assert.equal(store.take('other',{preventiveActions:true}),undefined);
 assert.equal(store.take('owner',{spaceWorkspace:true}),undefined);
 assert.deepEqual(plain(store.take('owner',{preventiveActions:true})),{key,text:'Conflicto horario comprobado; sugiere alternativas sin cambiar la agenda.'});
 assert.equal(store.take('owner',{preventiveActions:true}),undefined);
 const next=draftModule.stageCentralPreventiveDraft('owner','Consulta de calendario');
 assert.ok(next>key);assert.equal(draftModule.takeCentralPreventiveDraft('owner').text,'Consulta de calendario');
 draftModule.stageCentralPreventiveDraft('owner','No debe salir después de cambiar de cuenta');notifySessionChanged();
 assert.equal(draftModule.takeCentralPreventiveDraft('owner'),undefined);
 const expiring=store.stagePreventive('owner','Caduca');now+=draftModule.CENTRAL_CONSULTATION_DRAFT_TTL;
 assert.equal(store.take('owner',{preventiveActions:true}),undefined);
});

test('preventive draft input is bounded and cannot accept an empty context',()=>{
 const store=draftModule.createCentralConsultationDraftStore();
 for(const [owner,text] of [['','consulta'],['owner',''],['owner','x'.repeat(4001)]])assert.throws(()=>store.stagePreventive(owner,text));
});
