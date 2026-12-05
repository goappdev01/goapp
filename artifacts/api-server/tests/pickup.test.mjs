import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture,contract as c,customer,merchant,stranger,draft,config} from './helpers/pickup-fixture.mjs';
const rejects=(p,code)=>assert.rejects(p,e=>e.code===code);
const proposal=(o,changes={})=>({type:'propose',proposalId:'proposal-1',lines:o.lines.map(({estimateMinor,...l})=>l),window:o.window,totalMinor:900,message:'Importe y preparación propuestos',...changes});

test('13 canonical food sections, multi-activity configuration and no service fields',()=>{
 assert.equal(c.FOOD_PICKUP_CATEGORIES.length,13);assert.equal(new Set(c.FOOD_PICKUP_CATEGORIES.map(c=>c.id)).size,13);assert.equal(c.validatePickupDraft(draft()).lines.length,1);
 for(const field of ['professionalId','tableId','partySize','durationMinutes'])assert.equal(field in draft(),false);
 assert.equal(c.validatePickupConfig(config()).categories.length,2);
});
for(const quantity of ['0','-1','NaN','1.2345','1e3',''])test('reject invalid quantity '+JSON.stringify(quantity),()=>assert.throws(()=>c.validatePickupDraft({...draft(),lines:[{...draft().lines[0],quantity}]}),e=>e.code==='INVALID_QUANTITY'));
test('decimal quantities and server catalogue prices are exact in cents, not client hints',async()=>{
 const f=fixture(),d=draft();d.lines[0]={...d.lines[0],productId:'fish',title:'Untrusted title',quantity:'1,5'};const o=await f.create(d);
 assert.equal(o.lines[0].title,'Producto de prueba');assert.equal(o.lines[0].estimateMinor,488);assert.equal(o.totalMinor,null);assert.equal(o.payment,'at_pickup');
});
test('free text needs no catalogue, price, duration or professional',async()=>{const f=fixture(),o=await f.create();assert.equal(o.status,'pending');assert.equal(o.lines[0].estimateMinor,null);assert.equal(o.totalMinor,null);assert.equal(f.state.projections[0].value.sourceId,o.id);});
test('full synthetic lifecycle with exact accepted price, both identities read the same ID',async()=>{
 const f=fixture();let o=await f.create();o=await f.action(o,proposal(o));o=await f.action(o,{type:'accept_proposal',proposalId:o.proposal.id},customer);
 for(const status of ['confirmed','preparing','ready','delivered'])o=await f.action(o,{type:'status',status});
 assert.equal(o.status,'delivered');assert.equal(o.totalMinor,900);assert.equal(f.state.orders.length,1);
 for(const actor of [customer,merchant])assert.equal((await f.service.read(actor)).orders[0].id,o.id);
 assert.equal((await f.service.read(stranger)).orders.length,0);assert.equal(f.state.projections.at(-1).value.completed,true);
});
test('two simultaneous sends with same identity/key persist one order and one projection',async()=>{
 const f=fixture();const a=await Promise.all([f.create(draft(),'same','key'),f.create(draft(),'same','key')]);assert.equal(a[0].id,a[1].id);assert.equal(f.writes,1);assert.equal(f.state.projections.length,1);
 const changed={...draft(),notes:'Different'};await rejects(f.create(changed,'same','key'),'IDEMPOTENCY_CONFLICT');
});
test('retry after lost response returns exact original receipt, no extra write',async()=>{const f=fixture();const first=await f.create(draft(),'lost','same-key');const retry=await f.create(draft(),'lost','same-key');assert.deepEqual(retry,first);assert.equal(f.writes,1);});
test('failed transaction leaves no order, request receipt or calendar outbox; retry works',async()=>{const f=fixture();f.failNextCommit();await assert.rejects(f.create(draft(),'rollback','key'));assert.equal(f.state.orders.length,0);assert.equal(f.state.projections.length,0);assert.equal((await f.create(draft(),'rollback','key')).revision,1);});
test('capacity is serialized across concurrent orders in the preparation slot',async()=>{const f=fixture({capacity:1}),result=await Promise.allSettled([f.create(),f.create()]);assert.equal(result.filter(r=>r.status==='fulfilled').length,1);assert.equal(result.find(r=>r.status==='rejected').reason.code,'CAPACITY_FULL');assert.equal(f.state.orders.length,1);});
test('adjacent requested windows still consume the same configured slot capacity',async()=>{const f=fixture({capacity:1});await f.create();const d=draft();d.window={startsAt:'2026-12-05T11:00:00.000Z',endsAt:'2026-12-05T11:30:00.000Z'};await rejects(f.create(d),'CAPACITY_FULL');});
test('cancelled orders release preparation capacity but retain history and identity',async()=>{const f=fixture({capacity:1});let o=await f.create();o=await f.action(o,{type:'status',status:'cancelled'},customer);await f.create();assert.equal(f.state.orders.length,2);assert.equal(f.state.projections.find(p=>p.key===o.id+':2').value.visible,false);});
test('customer cannot confirm, deliver or edit another business; merchant cannot accept for customer',async()=>{
 const f=fixture(),o=await f.create();await rejects(f.action(o,{type:'status',status:'confirmed'},customer),'INVALID_TRANSITION');await rejects(f.action(o,{type:'message',message:'test'},stranger),'FORBIDDEN');
 const p=await f.action(o,proposal(o));await rejects(f.action(p,{type:'accept_proposal',proposalId:'proposal-1'},merchant),'PROPOSAL_CHANGED');
});
test('price over budget cannot be imposed; exact revised terms require customer acceptance',async()=>{
 const f=fixture();let o=await f.create();const original=structuredClone(o);o=await f.action(o,proposal(o,{totalMinor:1500}));assert.deepEqual(o.window,original.window);assert.equal(o.totalMinor,null);
 await rejects(f.action(o,{type:'status',status:'confirmed'}),'ACCEPTANCE_REQUIRED');
 o=await f.action(o,{type:'accept_proposal',proposalId:'proposal-1'},customer);assert.equal(o.approvedOverBudgetMinor,1500);assert.equal(o.totalMinor,1500);
 for(const status of ['confirmed','preparing','ready','delivered'])o=await f.action(o,{type:'status',status});assert.equal(o.status,'delivered');
});
test('substitution and pickup-window proposal preserve agreed lines/time until accepted',async()=>{
 const f=fixture();let o=await f.create();const original=structuredClone(o),lines=[{...draft().lines[0],title:'Sustituto sintético'}],window={startsAt:'2026-12-05T11:00:00.000Z',endsAt:'2026-12-05T11:30:00.000Z'};
 o=await f.action(o,proposal(o,{lines,window}));assert.deepEqual(o.lines,original.lines);assert.deepEqual(o.window,original.window);
 o=await f.action(o,{type:'accept_proposal',proposalId:'proposal-1'},customer);assert.equal(o.lines[0].title,lines[0].title);assert.deepEqual(o.window,window);assert.equal(o.id,original.id);
});
test('rejecting proposal retains original agreement; stale revision cannot overwrite',async()=>{const f=fixture(),o=await f.create();let p=await f.action(o,proposal(o));p=await f.action(p,{type:'reject_proposal',proposalId:'proposal-1'},customer);assert.equal(p.totalMinor,null);assert.equal(p.proposal,null);await rejects(f.action(o,{type:'message',message:'stale'}),'REVISION_CONFLICT');});
test('a ready order can propose final price but cannot replace prepared products',async()=>{const f=fixture();let o=await f.create();for(const status of ['confirmed','preparing','ready'])o=await f.action(o,{type:'status',status});await rejects(f.action(o,{type:'status',status:'delivered'}),'FINAL_PRICE_REQUIRED');await rejects(f.action(o,proposal(o,{lines:[{...draft().lines[0],title:'changed'}]})),'INVALID_TRANSITION');o=await f.action(o,proposal(o));o=await f.action(o,{type:'accept_proposal',proposalId:'proposal-1'},customer);o=await f.action(o,{type:'status',status:'delivered'});assert.equal(o.status,'delivered');});
test('repetition copies requested products, clears pickup time/prices and never sends by itself',async()=>{const f=fixture(),o=await f.create(),d=c.repeatPickupOrder(o);assert.equal(d.window.startsAt,'');assert.equal('estimateMinor' in d.lines[0],false);assert.equal('status' in d,false);assert.equal(f.writes,1);const usual=await f.service.execute(customer,{type:'usual',requestId:'usual-key',id:'usual-1',title:'Compra habitual',orderId:o.id});assert.equal(usual.customerId,customer.userId);assert.equal((await f.service.read(stranger)).usuals.length,0);assert.equal(f.state.orders.length,1);});
test('configuration checks membership, compare-and-swap and leaves commercial publication unchanged',async()=>{const f=fixture(),value=config();await rejects(f.service.execute(stranger,{type:'config',requestId:'foreign',expectedRevision:1,config:value}),'FORBIDDEN');const saved=await f.service.execute(merchant,{type:'config',requestId:'save-config',expectedRevision:1,config:{...value,freeText:false}});assert.equal(saved.revision,2);assert.equal(f.state.business.id,'synthetic-shop');await rejects(f.create(),'CATALOG_REQUIRED');await rejects(f.service.execute(merchant,{type:'config',requestId:'old-config',expectedRevision:1,config:value}),'REVISION_CONFLICT');});
test('closed orders cannot reopen or generate new projections by a later command',async()=>{const f=fixture();let o=await f.create();o=await f.action(o,{type:'status',status:'rejected'});const count=f.state.projections.length;await rejects(f.action(o,{type:'status',status:'confirmed'}),'TERMINAL_ORDER');assert.equal(f.state.projections.length,count);});
for(const [name,mutate,code] of [
 ['disabled',d=>d.enabled=false,'PICKUP_DISABLED'],['lead',d=>d.minimumLeadMinutes=300,'LEAD_TIME'],['outside',d=>d.windows[0].from='13:00','OUTSIDE_WINDOW'],
 ['overlap',d=>d.windows.push({...d.windows[0]}),'OVERLAPPING_WINDOWS'],['timezone',d=>d.timezone='invalid/zone','INVALID_TIMEZONE'],
])test('configuration prevents '+name,()=>{const cfg=config();mutate(cfg);assert.throws(()=>c.assertPickupSlot(cfg,draft().window,'2026-12-05T08:00:00.000Z'),e=>e.code===code);});
test('local time is converted by business zone; DST gaps/ambiguities and invalid dates are rejected',()=>{
 assert.equal(c.pickupLocalWindow('2026-12-05','11:00','11:30','Europe/Madrid').startsAt,'2026-12-05T10:00:00.000Z');
 for(const [date,from,to] of [['2026-03-29','02:10','02:40'],['2026-10-25','02:10','02:40'],['2026-02-31','10:00','10:30']])assert.throws(()=>c.pickupLocalWindow(date,from,to,'Europe/Madrid'));
});
test('no explicit customer confirmation means no write',async()=>{const f=fixture();await rejects(f.service.execute(customer,{type:'create',requestId:'not-confirmed',orderId:'x',draft:draft(),confirmed:false}),'CONFIRMATION_REQUIRED');assert.equal(f.writes,0);});

test('pickup configuration never widens the established business opening hours',async()=>{const f=fixture(),cfg=config();cfg.windows[0].to='16:00';await rejects(f.service.execute(merchant,{type:'config',requestId:'closed-business',expectedRevision:1,config:cfg}),'OUTSIDE_OPENING_HOURS');assert.equal(f.state.business.config.revision,1);});

test('same business membership cannot read or act on a different unauthorized branch',async()=>{const f=fixture(),o=await f.create(),actor={userId:'branch-staff',businessScopes:[{businessId:o.businessId,branchId:'other-branch'}]};assert.equal((await f.service.read(actor)).orders.length,0);await rejects(f.action(o,{type:'status',status:'confirmed'},actor),'FORBIDDEN');});

test('accepted/replaced proposals retain exact previous terms for historical review',async()=>{const f=fixture();let o=await f.create();const original=structuredClone(o);o=await f.action(o,proposal(o,{totalMinor:1500}));const proposed=structuredClone(o.proposal);o=await f.action(o,{type:'accept_proposal',proposalId:'proposal-1'},customer);assert.deepEqual(o.history.at(-1).previousTerms.lines,original.lines);assert.deepEqual(o.history.at(-1).previousProposal,proposed);assert.equal(o.totalMinor,1500);});

test('the same pickup contract accepts restaurant activity IDs without imposing food taxonomy or table/staff rules',()=>{const cfg={...config(),categories:['restaurante']};assert.equal(c.validatePickupConfig(cfg).categories[0],'restaurante');});
