import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const business='33333333-3333-4333-8333-333333333333',service='44444444-4444-4444-8444-444444444444',second='55555555-5555-4555-8555-555555555555',owner='11111111-1111-4111-8111-111111111111',document='66666666-6666-4666-8666-666666666666';
const photo='go-storage:'+business+'/77777777-7777-4777-8777-777777777777.jpg';
const plain=value=>JSON.parse(JSON.stringify(value));
function load(file,modules={}){
 const context={exports:{},Error,Date,JSON,URLSearchParams,Set,Map,console,process:{env:{}},require:name=>modules[name]??{}};
 vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{esModuleInterop:false,alwaysStrict:false,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);return context.exports;
}
function fixture(options={}){
 const calls=[],rows=options.rows??[{id:service,business_id:business,active:true,ui_metadata:{photoUris:[photo]}}];
 const api=load('src/lib/bookingDesignSelections.ts',{'./supabase':{bearerHeader:()=>({Authorization:'Bearer original-user'}),supabaseRequest:async(url,init)=>{
  calls.push({url,init});assert.equal(init.headers.Authorization,'Bearer original-user');
  if(options.offline)throw Error('private upstream details');
  if(url.startsWith('/rest/v1/services?'))return Response.json(rows);
  if(url.startsWith('/rest/v1/businesses?'))return Response.json([{id:business,owner_id:owner,verified:true,booking_enabled:options.published??false}]);
  if(url==='/auth/v1/user')return Response.json({id:options.caller??owner});
  throw Error('Unexpected request');
 }}});
 const req={header:name=>name==='x-go-booking-source'?options.source:'Bearer original-user'},res={statusCode:200,body:null,status(code){this.statusCode=code;return this;},json(body){this.body=plain(body);return this;}};
 return{api,calls,res,prepare:(choices=[{serviceId:service,photoRef:photo}],notes='Notas humanas',ids=[service])=>api.prepareBookingDesignNotes(req,res,business,ids,notes,choices)};
}
const mobile=load('../go-app-mobile/data/booking.ts');
test('mobile and server use the same strict versioned envelope and recover human notes without exposing JSON as notes',()=>{
 const server=fixture().api,choices=[{serviceId:service,photoRef:photo}],notes='Diseño elegido. Línea nueva\nComillas "🌍"';
 const stored=server.encodeBookingDesignNotes(notes,choices,[service]);assert.equal(stored,mobile.encodeBookingDesignNotes(notes,choices,[service]));
 assert.deepEqual(plain(server.decodeBookingDesignNotes(stored)),{notes,designSelections:choices});assert.deepEqual(plain(mobile.decodeBookingDesignNotes(stored)),{notes,designSelections:choices});
 assert.equal(server.encodeBookingDesignNotes('Nota sin diseño',undefined),'Nota sin diseño');
 assert.deepEqual(plain(mobile.getBookingDesignSelections({notes:stored})),choices);
});
test('untrusted malformed envelopes, signed URLs, duplicate services, unknown keys and oversized arrays cannot become design choices',()=>{
 const server=fixture().api;
 for(const invalid of [[{serviceId:service,photoRef:'https://example.invalid/signed?token=secret'}],[{serviceId:service,photoRef:photo,admin:true}],[{serviceId:service,photoRef:photo},{serviceId:service,photoRef:photo}],Array(33).fill({serviceId:service,photoRef:photo})]){
  assert.equal(server.normalizeBookingDesignSelections(invalid),null);assert.equal(mobile.normalizeBookingDesignSelections(invalid),null);
 }
 for(const value of ['GO-DESIGN/1:{broken','GO-DESIGN/1:'+JSON.stringify({version:2,notes:'nota',designSelections:[]}), 'GO-DESIGN/1:'+JSON.stringify({version:1,notes:'nota',designSelections:[],extra:true})]){
  assert.deepEqual(plain(server.decodeBookingDesignNotes(value).designSelections),[]);assert.equal(server.decodeBookingDesignNotes(value).notes,value);
 }
 assert.deepEqual(plain(mobile.getBookingDesignSelections({designSelections:[{serviceId:service,photoRef:'file:///private.jpg'}]})),[]);
});
test('the persisted 4000 character limit includes the complete design envelope and fails before any upstream read or write',async()=>{
 const f=fixture(),choice=[{serviceId:service,photoRef:photo}],overhead=f.api.encodeBookingDesignNotes('',choice).length;
 const boundary='a'.repeat(4000-overhead);assert.equal(f.api.encodeBookingDesignNotes(boundary,choice).length,4000);
 const result=await f.prepare(choice,boundary+'a');assert.equal(result.ok,false);assert.equal(f.res.statusCode,400);assert.equal(f.calls.length,0);assert.match(f.res.body.error,/límite/);
 assert.throws(()=>mobile.encodeBookingDesignNotes(boundary+'a',choice,[service]),/límite/);
});
test('a current design is bound to the exact selected service and same business under the original caller JWT',async()=>{
 const f=fixture(),result=await f.prepare();assert.equal(result.ok,true);assert.equal(f.calls.length,1);
 assert.deepEqual(plain(f.api.decodeBookingDesignNotes(result.notes)),{notes:'Notas humanas',designSelections:[{serviceId:service,photoRef:photo}]});
 const wrong=fixture();assert.equal((await wrong.prepare([{serviceId:second,photoRef:photo}])).ok,false);assert.equal(wrong.calls.length,0);
});
test('retired photos, hidden/inactive services and another tenant are rejected without a booking write',async()=>{
 for(const row of [{id:service,business_id:business,active:true,ui_metadata:{photoUris:[]}},{id:service,business_id:business,active:true,ui_metadata:{photoUris:[photo],visible:false}},{id:service,business_id:business,active:false,ui_metadata:{photoUris:[photo]}},{id:service,business_id:second,active:true,ui_metadata:{photoUris:[photo]}}]){
  const f=fixture({rows:[row]});assert.equal((await f.prepare()).ok,false);assert.equal(f.res.statusCode,400);assert.ok(f.calls.every(call=>!call.init.method||call.init.method==='GET'));
 }
 const otherPhoto='go-storage:'+second+'/77777777-7777-4777-8777-777777777777.jpg',f=fixture({rows:[{id:service,business_id:business,active:true,ui_metadata:{photoUris:[otherPhoto]}}]});
 assert.equal((await f.prepare([{serviceId:service,photoRef:otherPhoto}])).ok,false);
});
test('an OWNER photo stays bound to its exact private document, owner identity and private business; publication does not grant access',async()=>{
 const ref='go-storage:owner/'+owner+'/'+document+'/77777777-7777-4777-8777-777777777777.jpg',rows=[{id:service,business_id:business,active:true,ui_metadata:{photoUris:[ref]}}],source='demo_business_'+owner+'_'+document;
 const f=fixture({rows,source});assert.equal((await f.prepare([{serviceId:service,photoRef:ref}])).ok,true);
 for(const option of [{source:'different-source'},{source,caller:second},{source,published:true}]){const bad=fixture({rows,...option});assert.equal((await bad.prepare([{serviceId:service,photoRef:ref}])).ok,false);}
});
test('a catalogue failure is public and recoverable, while no design preserves the legacy notes contract',async()=>{
 const unavailable=fixture({offline:true});assert.equal((await unavailable.prepare()).ok,false);assert.equal(unavailable.res.statusCode,503);assert.doesNotMatch(JSON.stringify(unavailable.res.body),/private upstream/);
 const legacy=fixture();assert.deepEqual(plain(await legacy.prepare([],'Sin foto')),{ok:true,notes:'Sin foto'});assert.equal(legacy.calls.length,0);
});
