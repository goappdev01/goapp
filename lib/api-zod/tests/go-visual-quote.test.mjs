import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import {z} from 'zod';
import {fileURLToPath} from 'node:url';
const context=vm.createContext({console,Map,Set,Error}),cache=new Map();
const zod=new vm.SyntheticModule(['z'],function(){this.setExport('z',z);},{context});
async function load(file){
 if(cache.has(file))return cache.get(file);
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const module=new vm.SourceTextModule(code,{context,identifier:file});cache.set(file,module);
 await module.link((specifier,source)=>specifier==='zod'?zod:load(path.resolve(path.dirname(source.identifier),specifier+'.ts')));return module;
}
const quoteModule=await load(fileURLToPath(new URL('../src/go-visual-quote.ts',import.meta.url)));await quoteModule.evaluate();
const visual=cache.get(fileURLToPath(new URL('../src/go-visual.ts',import.meta.url))).namespace;
const {resolveGoVisualQuote,goVisualCanonicalTargetQuoteSchema}=quoteModule.namespace;
const copy=value=>JSON.parse(JSON.stringify(value));
const clock=Date.parse('2026-12-04T10:00:00.000Z');
function fixture(count=2){
 const scope={kind:'business',businessId:'11111111-1111-4111-8111-111111111111'};
 const items=['base','included'].map(id=>({id,businessId:scope.businessId,kind:'service',currency:'EUR'}));
 const catalog={version:1,revision:7,scope,groups:[{id:'cg',name:'Canonical',order:0,archived:false}],
  subgroups:[{id:'cs',name:'Existing offers',groupId:'cg',order:0,archived:false}],
  memberships:items.map((item,order)=>({id:'offer-'+item.id,itemId:item.id,subgroupId:'cs',order,archived:false}))};
 const document={version:1,id:'visual',revision:2,scope,catalogRevision:7,state:'draft',
  surface:{kind:'illustration',aspectRatio:1,name:'Explicit fictional fixture'},
  groups:[{id:'options',name:'Options',offerMembershipIds:['offer-base'],childGroupIds:[],min:0,max:1}],rules:[],
  zones:Array.from({length:count},(_,index)=>({id:'target-'+index,name:'Target '+index,shape:'rectangle',
   box:{x:0,y:0,width:.1,height:.1},groupIds:['options'],compatibilityKey:'fixture'}))};
 const selection={documentId:'visual',revision:2,zones:document.zones.map(zone=>({zoneId:zone.id,offerMembershipIds:['offer-base']}))};
 return{context:{scope,document,catalog,items,resources:new Set(),catalogToken:'a'.repeat(32),now:()=>clock,concurrency:2},
  intent:visual.goVisualQuoteIntent(document,selection,catalog)};
}
function canonical(request){return{status:'confirmed',request:copy(request),quoteId:'canonical-'+request.zoneId,
 quotedAt:new Date(clock-1000).toISOString(),expiresAt:new Date(clock+60000).toISOString(),currency:'EUR',minorUnitExponent:2,
 totalAmountMinor:500,durationMinutes:30,lines:[{itemId:'base',offerMembershipId:'offer-base',quantity:1,unitAmountMinor:500,lineAmountMinor:500,priceStatus:'confirmed'},
  {itemId:'included',quantity:1,unitAmountMinor:0,lineAmountMinor:0,priceStatus:'confirmed'}]};}
const resolve=(fixture,resolver=async request=>canonical(request))=>resolveGoVisualQuote(fixture.intent,'review-1',fixture.context,resolver);

for(const count of [2,20])test(`${count} equal offer selections remain separate canonical destinations with automatic associations`,async()=>{
 const f=fixture(count),requests=[],snapshot=await resolve(f,async request=>{requests.push(request);return canonical(request);});
 assert.equal(requests.length,count);assert.equal(new Set(requests.map(request=>request.zoneId)).size,count);
 assert.equal(snapshot.targets.length,count);assert.equal(snapshot.totalAmountMinor,500*count);assert.equal(snapshot.quoteOnly,true);
 assert.equal(snapshot.targets[0].lines[1].itemId,'included');assert.equal(snapshot.targets[0].lines[1].lineAmountMinor,0);
 assert.equal(snapshot.targets[0].durationMinutes,30);assert.equal('durationMinutes' in snapshot,false);assert.equal('bookingId' in snapshot,false);
});

test('exported strict JSON contracts reject invented prices, duplicate targets and repeated offers before calling the canonical engine',async()=>{
 for(const mutate of [intent=>intent.price=1,intent=>intent.targets.push(copy(intent.targets[0])),intent=>intent.targets[0].offerMembershipIds.push('offer-base')]){
  const f=fixture();mutate(f.intent);let calls=0;
  await assert.rejects(resolve(f,async request=>{calls++;return canonical(request);}));assert.equal(calls,0);
 }
 assert.equal(typeof visual.goVisualSelectionSchema.parse,'function');assert.equal(typeof visual.goVisualQuoteIntentSchema.parse,'function');
});

test('scope, document revision, catalog revision, unknown resource and owner planning scope are rejected before resolution',async()=>{
 for(const mutate of [f=>f.intent.scope.businessId='22222222-2222-4222-8222-222222222222',f=>f.intent.documentRevision++,
  f=>f.intent.catalogRevision++,f=>f.context.document.zones[0].resourceId='unverified']){
  const f=fixture();mutate(f);let calls=0;await assert.rejects(resolve(f,async request=>{calls++;return canonical(request);}));assert.equal(calls,0);
 }
 const f=fixture(),scope={kind:'owner-document',ownerUserId:f.context.scope.businessId,documentKey:'legacy',businessId:'demo_business_'+f.context.scope.businessId};
 f.context.scope=scope;f.context.catalog.scope=scope;f.context.document.scope=scope;f.context.items.forEach(item=>item.businessId=scope.businessId);f.intent.scope=scope;
 await assert.rejects(resolve(f),/VISUAL_QUOTE_SCOPE_UNSUPPORTED/);
});

test('duplicate canonical identities inside a destination cannot bypass the existing offer resolver',async()=>{
 const f=fixture();f.context.catalog.subgroups.push({id:'cs2',name:'Other offer',groupId:'cg',order:1,archived:false});
 f.context.catalog.memberships.push({id:'base-linked',itemId:'base',subgroupId:'cs2',order:0,archived:false});
 f.context.document.groups[0].max=null;f.context.document.groups[0].offerMembershipIds.push('base-linked');f.intent.targets[0].offerMembershipIds.push('base-linked');
 let calls=0;await assert.rejects(resolve(f,async request=>{calls++;return canonical(request);}),/CHOOSE_ONE_OFFER/);assert.equal(calls,0);
});

test('canonical echo must match target, scope, revisions, token, resource, quantity and selection exactly',async()=>{
 for(const mutate of [quote=>quote.request.zoneId='wrong',quote=>quote.request.scope.businessId='22222222-2222-4222-8222-222222222222',
  quote=>quote.request.documentRevision++,quote=>quote.request.catalogRevision++,quote=>quote.request.catalogToken='b'.repeat(32),
  quote=>quote.request.resourceId='invented',quote=>quote.request.quantity=2,quote=>quote.request.offerMembershipIds=['offer-included']]){
  await assert.rejects(resolve(fixture(),async request=>{const quote=canonical(request);mutate(quote);return quote;}),/VISUAL_CANONICAL_QUOTE_(MISMATCH|INVALID)/);
 }
});

test('pending, unreviewed private prices, response errors, invalid lines and unavailable canonical items cannot become snapshots',async()=>{
 for(const mutate of [quote=>quote.status='pending',quote=>quote.error='failed',quote=>quote.lines[0].priceStatus='unreviewed',
  quote=>quote.lines[0].unitAmountMinor=null,quote=>quote.lines.push(copy(quote.lines[0])),quote=>quote.lines[0].quantity=0,
  quote=>quote.lines[0].itemId='foreign',quote=>quote.lines[0].quantity=2,quote=>quote.lines.splice(0,1),quote=>quote.totalAmountMinor++]){
  await assert.rejects(resolve(fixture(),async request=>{const quote=canonical(request);mutate(quote);return quote;}),/VISUAL_CANONICAL_QUOTE_(INVALID|LINES_INVALID)/);
 }
 assert.equal(goVisualCanonicalTargetQuoteSchema.safeParse({status:'failed'}).success,false);
});

test('money is explicit minor units and must match authoritative item currency and every target exponent',async()=>{
 await assert.rejects(resolve(fixture(),async request=>({...canonical(request),currency:'USD'})),/VISUAL_QUOTE_CURRENCY_MISMATCH/);
 await assert.rejects(resolve(fixture(),async request=>({...canonical(request),minorUnitExponent:request.zoneId==='target-0'?2:0})),/VISUAL_QUOTE_CURRENCY_MISMATCH/);
 await assert.rejects(resolve(fixture(),async request=>{const quote=canonical(request);quote.lines[0].lineAmountMinor=Number.MAX_SAFE_INTEGER;
  quote.totalAmountMinor=Number.MAX_SAFE_INTEGER;return quote;}),/VISUAL_QUOTE_AMOUNT_OVERFLOW/);
});

test('bounded concurrency calls each destination once and preserves destination order when responses arrive out of order',async()=>{
 const f=fixture(20);let release,active=0,peak=0,calls=0;const gate=new Promise(resolve=>release=resolve);
 const pending=resolve(f,async request=>{calls++;active++;peak=Math.max(peak,active);await gate;
  if(request.zoneId==='target-0')await Promise.resolve();active--;return canonical(request);});
 for(let tick=0;tick<6;tick++)await Promise.resolve();assert.equal(calls,2);release();const snapshot=await pending;
 assert.equal(peak,2);assert.equal(calls,20);assert.deepEqual(copy(snapshot.targets.map(target=>target.request.zoneId)),f.intent.targets.map(target=>target.zoneId));
});

test('a rejected canonical target waits for its in-flight peers, emits no partial snapshot and safely retries',async()=>{
 const f=fixture();let release,finished=false;const gate=new Promise(resolve=>release=resolve);
 const pending=resolve(f,async request=>{if(request.zoneId==='target-0')throw Error('canonical unavailable');await gate;finished=true;return canonical(request);});
 let settled=false;pending.catch(()=>{settled=true;});for(let tick=0;tick<6;tick++)await Promise.resolve();assert.equal(settled,false);
 release();await assert.rejects(pending,/VISUAL_CANONICAL_QUOTE_FAILED/);assert.equal(finished,true);assert.equal((await resolve(f)).targets.length,2);
});

test('future, expired and expired-during-resolution quotes fail using the server clock, and context changes invalidate the whole result',async()=>{
 for(const mutate of [quote=>quote.expiresAt=new Date(clock).toISOString(),quote=>quote.quotedAt=new Date(clock+1).toISOString(),
  quote=>quote.expiresAt=quote.quotedAt])await assert.rejects(resolve(fixture(),async request=>{const quote=canonical(request);mutate(quote);return quote;}),/VISUAL_CANONICAL_QUOTE_EXPIRED/);
 const f=fixture();let current=clock;f.context.now=()=>current;
 await assert.rejects(resolve(f,async request=>{const quote=canonical(request);if(request.zoneId==='target-1')current=clock+60001;return quote;}),/VISUAL_CANONICAL_QUOTE_EXPIRED/);
 const changed=fixture();await assert.rejects(resolve(changed,async request=>{changed.context.catalogToken='b'.repeat(32);return canonical(request);}),/VISUAL_QUOTE_CONTEXT_CHANGED/);
});

test('snapshot and callback requests are deeply frozen independent copies without freezing repository or engine data',async()=>{
 const f=fixture(),responses=[];const before=JSON.stringify(f.intent);
 const snapshot=await resolve(f,async request=>{assert.equal(Object.isFrozen(request),true);assert.equal(Object.isFrozen(request.offerMembershipIds),true);
  const response=canonical(request);responses.push(response);return response;});
 assert.equal(Object.isFrozen(snapshot),true);assert.equal(Object.isFrozen(snapshot.targets[0].lines[0]),true);
 assert.throws(()=>{snapshot.targets[0].lines[0].lineAmountMinor=1;},TypeError);
 responses[0].lines[0].lineAmountMinor=1;responses[0].request.scope.businessId='changed';f.context.document.zones[0].name='Changed later';
 assert.equal(snapshot.targets[0].lines[0].lineAmountMinor,500);assert.equal(snapshot.scope.businessId,'11111111-1111-4111-8111-111111111111');
 assert.equal(JSON.stringify(f.intent),before);assert.equal(Object.isFrozen(f.context.document),false);assert.equal(Object.isFrozen(responses[0]),false);
});
