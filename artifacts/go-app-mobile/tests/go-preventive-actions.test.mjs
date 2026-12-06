import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(path.join(process.cwd(),'package.json'));
const ts=require('typescript');
function load(file,deps={}){
  const context={exports:{},Date,Intl,Math,JSON,Set,Map,console,require:name=>{
    if(name in deps)return deps[name];
    throw Error('Unexpected import '+name);
  }};
  const source=fs.readFileSync(file,'utf8');
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,alwaysStrict:false}}).outputText;
  vm.runInNewContext(code,context,{filename:file});return context.exports;
}
const core=load('lib/goActionCompletion.ts');
const preventive=load('lib/goPreventiveActions.ts',{'./goActionCompletion':core});
const scope={userId:'owner-a',context:'live:USER'},other={userId:'owner-b',context:'live:USER'};
const now=Date.parse('2030-01-01T00:00:00Z');
const entry=(id,start,end,extra={})=>({id,kind:'sent',intentKey:'task',intentLabel:'Task',color:'#fff',place:'',
 dateISO:start.slice(0,10),date:start.slice(0,10),time:start.slice(11,16),duration:'',contactName:'',phone:'',estado:'aceptado',
 ownerUserId:scope.userId,actionContext:scope.context,type:'TAREA_INTERNA',notes:id,startDatetime:start,endDatetime:end,...extra});

test('real calendar overlap creates a deterministic, expiring warning with exact evidence',()=>{
 const first=entry('first','2030-01-01T09:00:00Z','2030-01-01T10:00:00Z');
 const second=entry('second','2030-01-01T09:45:00Z','2030-01-01T10:30:00Z');
 const [proposal]=preventive.detectCalendarOverlapProposals([first,second],scope,now);
 assert.equal(proposal.affectedEntry.id,'second');assert.equal(proposal.conflicts[0].entry.id,'first');
 assert.equal(proposal.conflicts[0].overlapMinutes,15);assert.equal(proposal.evidence.factOrEstimate,'fact');
 assert.equal(proposal.evidence.reliability,'deterministic');assert.equal(proposal.evidence.sourceId,'go-calendar');
 assert.equal(proposal.expiresAt,Date.parse(second.startDatetime));
 assert.deepEqual(Array.from(preventive.detectCalendarOverlapProposals([first,second],scope,now),row=>row.id),[proposal.id]);
 assert.ok(proposal.id.length<64);
});

test('adjacent events do not conflict; missing duration stays unknown, never a one-hour estimate',()=>{
 const first=entry('first','2030-01-01T09:00:00Z','2030-01-01T10:00:00Z');
 const adjacent=entry('adjacent','2030-01-01T10:00:00Z','2030-01-01T10:30:00Z');
 assert.equal(preventive.detectCalendarOverlapProposals([first,adjacent],scope,now).length,0);
 const missing=entry('missing','2030-01-01T09:30:00Z','');delete missing.endDatetime;missing.duration='';
 assert.equal(preventive.detectCalendarOverlapProposals([first,missing],scope,now).length,0);
 assert.equal(preventive.findUnassessedCalendarActivities([missing],scope,now)[0].entry.id,'missing');
 assert.match(preventive.findUnassessedCalendarActivities([missing],scope,now)[0].reason,/no se estima/);
});

test('ownership, context, cancellation, rejection and deleted rows are excluded without cross-account proposals',()=>{
 const first=entry('first','2030-01-01T09:00:00Z','2030-01-01T10:00:00Z');
 const second=entry('second','2030-01-01T09:30:00Z','2030-01-01T10:30:00Z');
 const foreign={...second,ownerUserId:other.userId};
 const wrongContext={...second,actionContext:'live:BUSINESS'};
 const cancelled={...second,bookingStatus:'cancelada'};
 const deleted={...second,id:'deleted',deleted:true};
 assert.equal(preventive.detectCalendarOverlapProposals([first,foreign,wrongContext,cancelled,deleted],scope,now).length,0);
 const proposal=preventive.detectCalendarOverlapProposals([first,second],scope,now)[0];
 const doc={...core.emptyCompletionDocument(scope),preventiveReviews:{}};
 const rejected=preventive.recordPreventiveRejection(doc,proposal.id,now);
 assert.equal(preventive.visiblePreventiveProposals([proposal],rejected).length,0);
 const changed=preventive.detectCalendarOverlapProposals([first,{...second,time:'09:40',startDatetime:'2030-01-01T09:40:00Z'}],scope,now)[0];
 assert.equal(preventive.visiblePreventiveProposals([changed],rejected).length,1);
 assert.equal(preventive.recordPreventiveRejection(rejected,proposal.id,now+1),rejected);
});

test('proposal validity expires as time advances and stale schedules create a new identity',()=>{
 const first=entry('first','2030-01-01T09:00:00Z','2030-01-01T10:00:00Z');
 const second=entry('second','2030-01-01T09:30:00Z','2030-01-01T10:30:00Z');
 const [proposal]=preventive.detectCalendarOverlapProposals([first,second],scope,now);
 assert.equal(preventive.detectCalendarOverlapProposals([first,second],scope,proposal.expiresAt).length,0);
 const changed={...second,startDatetime:'2030-01-01T09:35:00Z',time:'09:35'};
 const [next]=preventive.detectCalendarOverlapProposals([first,changed],scope,now);
 assert.notEqual(next.id,proposal.id);
});

test('dismissals stop suppressing a proposal after thirty days and are pruned from the existing document',()=>{
 const first=entry('first','2030-01-01T09:00:00Z','2030-01-01T10:00:00Z');
 const second=entry('second','2030-01-01T09:30:00Z','2030-01-01T10:30:00Z');
 const [proposal]=preventive.detectCalendarOverlapProposals([first,second],scope,now);
 const rejected=preventive.recordPreventiveRejection({...core.emptyCompletionDocument(scope),preventiveReviews:{}},proposal.id,now);
 assert.equal(preventive.visiblePreventiveProposals([proposal],rejected,now).length,0);
 assert.equal(preventive.visiblePreventiveProposals([proposal],rejected,now+31*24*60*60*1000).length,1);
 const pruned=preventive.prunePreventiveRejections(rejected,now+31*24*60*60*1000);
 assert.equal(pruned.preventiveReviews,undefined);
});

test('rejection history is scoped, bounded, and survives storage reload using the existing completion document',async()=>{
 const memory=new Map(),storage={async getItem(key){return memory.get(key)??null;},async setItem(key,value){memory.set(key,value);}};
 const makeStore=()=>load('lib/goActionCompletionStore.ts',{
   './goActionCompletion':core,
   './goBoardTaskActions':{async writeBoardCompletion(){}},
   './goTaskAccess':{async getTaskUser(){return scope.userId;}},
   '@react-native-async-storage/async-storage':{__esModule:true,default:storage},
 });
 const proposal=preventive.detectCalendarOverlapProposals([
   entry('one','2030-01-01T09:00:00Z','2030-01-01T10:00:00Z'),
   entry('two','2030-01-01T09:30:00Z','2030-01-01T10:30:00Z'),
 ],scope,now)[0];
 const first=makeStore();
 const doc=await first.updateCompletionDocument(scope,()=>true,current=>preventive.recordPreventiveRejection(current,proposal.id,now));
 assert.equal(doc.preventiveReviews[proposal.id].decision,'rejected');
 assert.equal(memory.size,1);
 const reloaded=makeStore(),restored=await reloaded.readCompletionDocument(scope);
 assert.equal(preventive.visiblePreventiveProposals([proposal],restored).length,0);
 assert.equal((await reloaded.readCompletionDocument(other)).preventiveReviews,undefined);
});
