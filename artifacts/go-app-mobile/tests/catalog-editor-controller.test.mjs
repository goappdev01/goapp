import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),h=require('./helpers/react-lifecycle.cjs');
const zod=createRequire(require.resolve('@workspace/api-zod'))('zod');
const structure=h.evaluate('../../lib/api-zod/src/catalog-structure.ts',{zod});
const editor=h.evaluate('../../lib/api-zod/src/catalog-editor.ts',{zod,'./catalog-structure':structure});
const api={...structure,...editor};
const {CatalogEditorController}=h.evaluate('data/catalogEditorController.ts',{'@workspace/api-zod':api});
const {catalogStructureDrop}=h.evaluate('data/catalogStructureDrag.ts',{'./catalogCategoryDraft':h.evaluate('data/catalogCategoryDraft.ts')});
let n=0;const uuid=()=>`10000000-0000-4000-8000-${String(++n).padStart(12,'0')}`;
const scope={kind:'business',businessId:uuid()};
const item={id:uuid(),kind:'product',name:'Producto',description:'Original',price:8,currency:'EUR',duration:0,active:true,private:false,photos:[]};
const base=()=>({scope,graph:null,items:[{...item}],catalogToken:'a'.repeat(32),activity:{sector:'belleza',activity:'unas'},capabilities:{edit:true,operationalRules:false}});
function fixture(save){const writes=[];const controller=new CatalogEditorController({read:async()=>base(),save:async(b,c)=>{writes.push(c);if(save)return save(b,c);return{...b,items:c.changes.length?c.changes:b.items,graph:{...c.graph,revision:c.expectedRevision+1},catalogToken:'b'.repeat(32)};}},uuid);return{controller,writes};}

test('controller stages edits, associations and undo without writing canonical data',async()=>{
 const {controller:c,writes}=fixture();await c.load();const original=c.state.draft;
 c.item({...item,name:'Corregido'});assert.equal(c.state.draft.items[0].name,'Corregido');assert.equal(writes.length,0);
 c.undo();assert.equal(c.state.draft.items[0].name,'Producto');c.undo();
 await c.save();assert.equal(writes.length,1);assert.equal(writes[0].changes[0].id,item.id);assert.equal(c.state.dirty,false);assert.equal(original.items[0].name,'Producto');
});
test('lost response retains draft and exact request reference; double press cannot execute twice',async()=>{
 let finish;const {controller:c,writes}=fixture(async(b,cmd)=>{await new Promise(r=>finish=r);throw Error('Network lost');});await c.load();c.item({...item,price:9});
 const saving=c.save();await assert.rejects(c.save(),/guardando/);finish();await assert.rejects(saving,/Network lost/);
 const request=writes[0].requestId;assert.equal(c.state.draft.items[0].price,9);assert.equal(c.state.dirty,true);
 const retry=c.save();finish();await assert.rejects(retry,/Network lost/);assert.equal(writes[1].requestId,request);assert.equal(writes.length,2);
});
test('session revocation invalidates late asynchronous results and clears private draft',async()=>{
 let finish;const {controller:c}=fixture(async(b,cmd)=>{await new Promise(r=>finish=r);return{...b,graph:{...cmd.graph,revision:1}};});await c.load();const pending=c.save();c.invalidate();finish();await pending;
 assert.equal(c.state.draft,null);assert.equal(c.state.base,null);assert.equal(c.state.busy,false);
});
test('revision, reference, service duration and scope checks fail before writes',async()=>{
 const {controller:c,writes}=fixture();await c.load();assert.throws(()=>c.item({...item,kind:'service',duration:0}));
 c.graph(g=>({...g,memberships:[...g.memberships,{id:uuid(),itemId:'foreign',subgroupId:g.subgroups[0].id,order:1,archived:false}]}));
 await assert.rejects(c.save(),/CATALOG_ITEM_MISSING/);assert.equal(writes.length,0);
});
test('AI hierarchy proposal preserves all item records, supports sector-neutral names and requires complete review',()=>{
 const graph=api.initialCatalogStructure(scope,[item],uuid);const next=api.applyCatalogHierarchyProposal(graph,[{id:item.id,group:'Uñas',subgroup:'Diseños'}],uuid);
 assert.equal(next.memberships.filter(m=>!m.archived).length,1);assert.equal(next.memberships.find(m=>!m.archived).itemId,item.id);assert.ok(next.groups.some(g=>g.name==='Uñas'));
 assert.throws(()=>api.applyCatalogHierarchyProposal(graph,[{id:'foreign',group:'x',subgroup:'y'}],uuid),/CATALOG_AI_ITEM_SET_CHANGED/);
});
test('initial projection links existing principal services and preserves category order without duplicating products',()=>{
 const first={...item,id:uuid(),kind:'service',name:'Principal uno',duration:30},second={...first,id:uuid(),name:'Principal dos'};
 const graph=api.initialCatalogStructure(scope,[item,first,second],uuid,[
  {itemId:item.id,sourceServiceId:second.id,category:'Después',groupOrder:2,categoryOrder:1,itemOrder:0},
  {itemId:item.id,sourceServiceId:first.id,category:'Antes',groupOrder:1,categoryOrder:0,itemOrder:0},
  {itemId:first.id,sourceServiceId:first.id,category:'Servicio',groupOrder:1,categoryOrder:2,itemOrder:0},
  {itemId:second.id,sourceServiceId:second.id,category:'Servicio',groupOrder:2,categoryOrder:2,itemOrder:0},
 ]);
 assert.equal(graph.groups[0].originServiceId,first.id);assert.equal(graph.groups[1].originServiceId,second.id);
 assert.equal(graph.subgroups[0].name,'Antes');assert.equal(graph.memberships.filter(m=>m.itemId===item.id).length,2);
 assert.equal(new Set(graph.memberships.map(m=>m.itemId)).size,3);
});
test('missing prices stay unknown and unchanged saves are immediate, with no redundant server write',async()=>{
 const snapshot=base();snapshot.items[0].price=null;
 const graph=api.initialCatalogStructure(scope,snapshot.items,uuid);
 assert.throws(()=>api.validateCatalogEditorSave({expectedRevision:0,catalogToken:snapshot.catalogToken,requestId:uuid(),graph,changes:[snapshot.items[0]]},snapshot),/CATALOG_PRICE_REVIEW_REQUIRED/);
 const {controller:c,writes}=fixture();await c.load();await c.save();await c.save();assert.equal(writes.length,1);
});
test('wrapped-card geometry finds exact destination and distinguishes all three drag levels',()=>{
 const graph=api.initialCatalogStructure(scope,[item],uuid),g=graph.groups[0].id,s=graph.subgroups[0].id,m=graph.memberships[0].id;
 const rects=[{id:g,kind:'group',x:10,y:20,width:350,height:500},{id:s,kind:'subgroup',x:16,y:70,width:338,height:400},{id:m,kind:'membership',x:20,y:120,width:145,height:180}];
 assert.deepEqual(JSON.parse(JSON.stringify(catalogStructureDrop(graph,rects,'membership',m,220,220))),{parentId:s,beforeId:null});
 assert.deepEqual(JSON.parse(JSON.stringify(catalogStructureDrop(graph,rects,'subgroup',s,200,120))),{parentId:g,beforeId:null});
 assert.deepEqual(JSON.parse(JSON.stringify(catalogStructureDrop(graph,rects,'group',g,200,120))),{parentId:'',beforeId:null});
 assert.equal(catalogStructureDrop(graph,rects,'membership',m,500,700),null);
});

test('imported heading hierarchy joins an existing edited graph without moving reviewed or archived memberships',async()=>{
 const kept={...item,id:uuid()},imported={...item,id:uuid(),kind:'service',name:'Manicura',duration:40},archived={...item,id:uuid()};
 const graph=api.initialCatalogStructure(scope,[kept,archived],uuid);
 graph.groups[0].name='Elegido por la empresa';graph.memberships[1].archived=true;
 const before=JSON.stringify(graph),snapshot={...base(),graph,items:[kept,archived,imported],initialLayout:[{itemId:imported.id,category:'Belleza › Manicura'}]};
 const c=new CatalogEditorController({read:async()=>snapshot,save:async()=>{throw Error('No write during read');}},uuid);
 await c.load();const next=c.state.draft.graph;
 assert.equal(JSON.stringify(graph),before);assert.equal(c.state.dirty,true);
 assert.deepEqual(next.groups[0],graph.groups[0]);assert.deepEqual(next.memberships.slice(0,2),graph.memberships);
 const member=next.memberships.find(m=>m.itemId===imported.id),sub=next.subgroups.find(s=>s.id===member.subgroupId);
 assert.equal(sub.name,'Manicura');assert.equal(next.groups.find(g=>g.id===sub.groupId).name,'Belleza');
 assert.equal(next.memberships.filter(m=>m.itemId===archived.id).length,1);
 assert.equal(api.reconcileCatalogImports(next,snapshot.items,uuid,snapshot.initialLayout),next,'reopening must not duplicate placements');
});
