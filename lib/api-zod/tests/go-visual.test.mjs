import {test} from 'node:test';
import assert from 'node:assert/strict';
import {visual} from './helpers/go-visual-loader.mjs';
const {validateGoVisualDocument,inspectGoVisualSelection,cloneGoVisualSelection,goVisualQuoteIntent,
 visualSurfaceLayout,visualSurfacePoint,hitGoVisualZone,cloneGoVisualGroup,visualGroupOffers,setGoVisualOffer}=visual;
const scope={kind:'business',businessId:'11111111-1111-4111-8111-111111111111'};
const items=['red','blue','shape'].map(id=>({id,businessId:scope.businessId,kind:'service',currency:'EUR'}));
const catalog={version:1,revision:7,scope,groups:[{id:'cg',name:'Canonical',order:0,archived:false}],
 subgroups:[{id:'cs',name:'Options',groupId:'cg',order:0,archived:false}],
 memberships:items.map((item,i)=>({id:'offer-'+item.id,itemId:item.id,subgroupId:'cs',order:i,archived:false}))};
const group=(id,offers,childGroupIds=[],min=0,max=null)=>({id,name:id,offerMembershipIds:offers,childGroupIds,min,max});
const zone=(id,x=0)=>({id,name:id,box:{x,y:0,width:.4,height:.4},shape:'rectangle',groupIds:['options'],compatibilityKey:'nail'});
const fixture=()=>({version:1,id:'visual',revision:2,scope,catalogRevision:7,state:'draft',
 surface:{kind:'illustration',aspectRatio:1,name:'Fixture, not a business'},
 groups:[group('options',[],['color','shape']),group('color',['offer-red','offer-blue'],[],1,1),group('shape',['offer-shape'])],
 zones:[zone('one'),zone('two',.6)],rules:[]});
const select=(zones=[])=>({documentId:'visual',revision:2,zones});
const chosen=(zoneId,ids)=>({zoneId,offerMembershipIds:ids});
const validate=doc=>validateGoVisualDocument(doc,scope,catalog,items);
const normalize=v=>JSON.parse(JSON.stringify(v));

test('one engine validates twenty individual nail targets and a different facility layout',()=>{
 const nail=fixture();nail.zones=Array.from({length:20},(_,i)=>({...zone('nail-'+i),box:{x:(i%5)*.2,y:Math.floor(i/5)*.2,width:.15,height:.15}}));
 assert.equal(validate(nail).zones.length,20);
 const court=fixture();court.surface={kind:'plan',name:'Facility fixture',aspectRatio:2};court.zones=[{...zone('court'),resourceId:'verified-court',compatibilityKey:'court'}];
 assert.throws(()=>validate(court),/RESOURCE_UNVERIFIED/);
 assert.equal(validateGoVisualDocument(court,scope,catalog,items,new Set(['verified-court'])).zones[0].resourceId,'verified-court');
});

test('selection preserves missing required choices as real issues and never invents prices',()=>{
 const doc=validate(fixture()),empty=inspectGoVisualSelection(doc,select(),catalog);
 assert.equal(empty.readyForQuote,false);assert.equal(empty.issues.length,2);
 const input=select([chosen('one',['offer-red']),chosen('two',['offer-blue'])]);
 const intent=goVisualQuoteIntent(doc,input,catalog);assert.equal(intent.requiresCanonicalQuote,true);
 assert.equal('totalPrice' in intent,false);assert.equal('price' in intent.targets[0],false);
 assert.throws(()=>goVisualQuoteIntent(doc,select(),catalog),/INCOMPLETE/);
});

test('full and partial cloning are atomic, compatible, and leave all originals unchanged',()=>{
 const doc=validate(fixture()),input=select([chosen('one',['offer-red','offer-shape']),chosen('two',['offer-blue'])]);
 const before=JSON.stringify([doc,input,catalog]);
 const full=cloneGoVisualSelection(doc,input,catalog,'one',['two']);
 assert.deepEqual(normalize(full.zones[1].offerMembershipIds),['offer-red','offer-shape']);
 const partial=cloneGoVisualSelection(doc,input,catalog,'one',['two'],['shape']);
 assert.deepEqual(normalize(partial.zones[1].offerMembershipIds),['offer-blue','offer-shape']);
 assert.equal(JSON.stringify([doc,input,catalog]),before);
 const incompatible=fixture();incompatible.zones[1].compatibilityKey='court';
 assert.throws(()=>cloneGoVisualSelection(incompatible,input,catalog,'one',['two']),/INCOMPATIBLE/);
 assert.equal(JSON.stringify([doc,input,catalog]),before);
});

test('nested groups share canonical offers, deduplicate links and clone only visual relationships',()=>{
 const doc=fixture();doc.groups[0].offerMembershipIds=['offer-red'];validate(doc);
 assert.equal(visualGroupOffers(doc,['options']).filter(v=>v==='offer-red').length,1);
 let id=0;const copy=cloneGoVisualGroup(doc,'options',()=>`clone-${++id}`);
 assert.equal(copy.document.groups.length,6);assert.equal(copy.groupId,'clone-1');validate(copy.document);
 assert.equal(items.length,3);assert.equal(catalog.memberships.length,3);
 copy.document.groups.find(g=>g.id===copy.groupId).name='Independent';assert.equal(doc.groups[0].name,'options');
});

test('large nesting uses iterative cycle validation instead of a fixed depth or call stack',()=>{
 const doc=fixture();doc.groups=Array.from({length:2500},(_,i)=>group('g'+i,[],i<2499?['g'+(i+1)]:[]));doc.zones=[];
 assert.equal(validate(doc).groups.length,2500);doc.groups.at(-1).childGroupIds=['g0'];assert.throws(()=>validate(doc),/CYCLE/);
});

test('canonical identities prevent double charge for two offers of one item in a target',()=>{
 const other={...catalog,subgroups:[...catalog.subgroups,{...catalog.subgroups[0],id:'cs-two'}],
  memberships:[...catalog.memberships,{...catalog.memberships[0],id:'red-linked',subgroupId:'cs-two'}]};
 const doc=fixture();doc.groups[1].offerMembershipIds.push('red-linked');validateGoVisualDocument(doc,scope,other,items);
 assert.throws(()=>inspectGoVisualSelection(doc,select([chosen('one',['offer-red','red-linked'])]),other),/CHOOSE_ONE_OFFER/);
});

test('dependency and incompatibility rules report conflicts without losing a selection',()=>{
 const doc=fixture();doc.rules=[{offerMembershipId:'offer-red',requires:['offer-shape'],excludes:['offer-blue']}];validate(doc);
 const input=select([chosen('one',['offer-red','offer-blue'])]);const before=JSON.stringify(input);
 const check=inspectGoVisualSelection(doc,input,catalog);assert.ok(check.issues.some(v=>v.code==='DEPENDENCY_MISSING'));
 assert.ok(check.issues.some(v=>v.code==='INCOMPATIBLE_CHOICES'));assert.ok(check.issues.some(v=>v.code==='TOO_MANY_CHOICES'));assert.equal(JSON.stringify(input),before);
});

test('one multi-target operation replaces single-choice options without changing the source draft',()=>{
 const doc=validate(fixture()),input=select([chosen('one',['offer-red','offer-shape']),chosen('two',['offer-red'])]);
 const before=JSON.stringify(input),next=setGoVisualOffer(doc,input,catalog,['one','two'],'offer-blue',true);
 assert.deepEqual(normalize(next.zones),[chosen('one',['offer-shape','offer-blue']),chosen('two',['offer-blue'])]);
 assert.equal(JSON.stringify(input),before);
 const cleared=setGoVisualOffer(doc,next,catalog,['one'],'offer-blue',false);
 assert.deepEqual(normalize(cleared.zones[0].offerMembershipIds),['offer-shape']);
 assert.ok(inspectGoVisualSelection(doc,cleared,catalog).issues.some(i=>i.zoneId==='one'&&i.code==='REQUIRED_CHOICES'));
});

test('incompatible targets and maximum limits reject atomically; dependencies remain visible for review',()=>{
 const doc=fixture();doc.groups[0].max=2;doc.rules=[{offerMembershipId:'offer-red',requires:['offer-shape'],excludes:[]}];validate(doc);
 const input=select([chosen('one',['offer-red'])]),before=JSON.stringify(input);
 assert.throws(()=>setGoVisualOffer(doc,input,catalog,['one','absent'],'offer-shape',true),/ZONE_MISSING/);
 assert.throws(()=>setGoVisualOffer(doc,input,catalog,[],'offer-shape',true),/ZONE_SELECTION_INVALID/);
 const limited=fixture();limited.groups[0].max=2;limited.groups[1].max=null;validate(limited);
 assert.throws(()=>setGoVisualOffer(limited,select([chosen('one',['offer-red','offer-shape'])]),catalog,['one'],'offer-blue',true),/LIMIT_REACHED/);
 assert.equal(JSON.stringify(input),before);
 const selected=setGoVisualOffer(doc,select(),catalog,['one'],'offer-red',true);
 assert.ok(inspectGoVisualSelection(doc,selected,catalog).issues.some(i=>i.code==='DEPENDENCY_MISSING'));
 assert.throws(()=>goVisualQuoteIntent(doc,selected,catalog),/INCOMPLETE/);
});

for(const [name,mutate,pattern]of [
 ['scope',d=>d.scope={...scope,businessId:'22222222-2222-4222-8222-222222222222'},/SCOPE_MISMATCH/],
 ['catalog revision',d=>d.catalogRevision=6,/CATALOG_STALE/],
 ['duplicate identity',d=>d.zones[1].id='one',/ID_DUPLICATE/],
 ['unknown offer',d=>d.groups[1].offerMembershipIds=['foreign'],/UNAVAILABLE/],
 ['dangling group',d=>d.groups[0].childGroupIds=['missing'],/GROUP_MISSING/],
 ['selection limits',d=>{d.groups[1].min=2;d.groups[1].max=1;},/LIMIT_INVALID/],
 ['self dependency',d=>d.rules=[{offerMembershipId:'offer-red',requires:['offer-red'],excludes:[]}],/CONTRADICTORY/],
 ['unreviewed price',d=>d.groups[0].price=99,/Unrecognized key|unrecognized/i],
 ['zone outside image',d=>d.zones[0].box.width=1.1,/less than|<=1|Too big/i],
])test('rejects invalid '+name,()=>{const doc=fixture();mutate(doc);assert.throws(()=>validate(doc),pattern);});

test('letterboxing, elliptical corners and polygons map to the real image in different screen sizes',()=>{
 const doc=fixture();doc.zones=[{...zone('ellipse'),shape:'ellipse',box:{x:0,y:0,width:1,height:1}}];validate(doc);
 const tall=visualSurfaceLayout(300,600,1);assert.deepEqual(normalize(tall),{x:0,y:150,width:300,height:300});
 assert.equal(visualSurfacePoint(tall,100,100),null);assert.equal(hitGoVisualZone(doc,tall,150,300),'ellipse');assert.equal(hitGoVisualZone(doc,tall,0,150),null);
 assert.equal(visualSurfacePoint({...tall,width:0},0,0),null);
 const wide=visualSurfaceLayout(800,400,1);assert.equal(hitGoVisualZone(doc,wide,400,200),'ellipse');
 doc.zones=[{...zone('triangle'),shape:'polygon',polygon:[{x:0,y:0},{x:1,y:0},{x:0,y:1}],box:{x:0,y:0,width:1,height:1}}];validate(doc);
 assert.equal(hitGoVisualZone(doc,tall,30,180),'triangle');assert.equal(hitGoVisualZone(doc,tall,280,430),null);
 assert.throws(()=>visualSurfaceLayout(0,200,1),/INVALID/);
});

test('stale selection, deleted targets and another catalog scope do not silently migrate',()=>{
 const doc=validate(fixture());assert.throws(()=>inspectGoVisualSelection(doc,{...select(),revision:1},catalog),/SELECTION_STALE/);
 assert.throws(()=>inspectGoVisualSelection(doc,select([chosen('deleted',[])]),catalog),/ZONE_MISSING/);
 assert.throws(()=>inspectGoVisualSelection(doc,select(),{...catalog,revision:8}),/CATALOG_STALE/);
 assert.throws(()=>inspectGoVisualSelection(doc,select(),{...catalog,scope:{...scope,businessId:'foreign'}}),/SCOPE_MISMATCH/);
});

test('draft geometry edits add, rename, resize, duplicate and remove independently of canonical commerce',()=>{
 const original=validate(fixture()),before=JSON.stringify(original);
 let next=visual.editGoVisualGeometry(original,{operation:'add',id:'detail',name:'Detail',shape:'ellipse',box:{x:.4,y:.4,width:.1,height:.1},groupIds:['color']});
 next=visual.editGoVisualGeometry(next,{operation:'rename',zoneId:'detail',name:'Ceiling detail'});
 next=visual.editGoVisualGeometry(next,{operation:'geometry',zoneId:'detail',box:{x:.3,y:.3,width:.2,height:.2}});
 next=visual.editGoVisualGeometry(next,{operation:'duplicate',zoneId:'detail',newId:'copy',name:'Other detail',box:{x:.6,y:.6,width:.2,height:.2}});
 assert.equal(next.zones.length,4);assert.equal(next.zones[2].name,'Ceiling detail');assert.deepEqual(normalize(next.zones[3].groupIds),['color']);validate(next);
 next.zones[3].groupIds.push('shape');assert.deepEqual(normalize(next.zones[2].groupIds),['color']);
 next=visual.editGoVisualGeometry(next,{operation:'remove',zoneIds:['copy','detail']});assert.equal(next.zones.length,2);
 assert.equal(JSON.stringify(original),before);assert.equal(next.groups.length,original.groups.length);assert.equal(next.revision,original.revision);
 assert.equal(items.length,3);assert.equal(catalog.memberships.length,3);
});

test('geometry commands reject published edits, dangling groups, invented prices and out-of-image bounds',()=>{
 const doc=validate(fixture()),before=JSON.stringify(doc),add={operation:'add',id:'new',name:'New',shape:'rectangle',box:{x:0,y:0,width:.2,height:.2},groupIds:[]};
 assert.throws(()=>visual.editGoVisualGeometry({...doc,state:'published'},add),/PUBLISHED_IMMUTABLE/);
 assert.throws(()=>visual.editGoVisualGeometry(doc,{...add,id:'one'}),/ID_DUPLICATE/);
 assert.throws(()=>visual.editGoVisualGeometry(doc,{...add,groupIds:['missing']}),/GROUP_MISSING/);
 assert.throws(()=>visual.editGoVisualGeometry(doc,{...add,price:20}),/Unrecognized|unrecognized/);
 assert.throws(()=>visual.editGoVisualGeometry(doc,{...add,resourceId:'invented'}),/Unrecognized|unrecognized/);
 assert.throws(()=>visual.editGoVisualGeometry(doc,{operation:'geometry',zoneId:'one',box:{x:.9,y:0,width:.2,height:.2}}));
 assert.throws(()=>visual.editGoVisualGeometry(doc,{operation:'remove',zoneIds:['one','missing']}),/ZONE_MISSING/);
 assert.equal(JSON.stringify(doc),before);
});

test('zones link, replace and remove existing option groups atomically without cloning commerce',()=>{
 const doc=validate(fixture()),before=JSON.stringify(doc);
 const append=visual.editGoVisualGeometry(doc,{operation:'groups',zoneIds:['one','two'],groupIds:['color'],mode:'append'});
 assert.deepEqual(normalize(append.zones[0].groupIds),['options','color']);
 const repeated=visual.editGoVisualGeometry(append,{operation:'groups',zoneIds:['one'],groupIds:['color'],mode:'append'});
 assert.deepEqual(normalize(repeated.zones[0].groupIds),['options','color']);
 const replace=visual.editGoVisualGeometry(repeated,{operation:'groups',zoneIds:['one'],groupIds:['shape'],mode:'replace'});
 assert.deepEqual(normalize(replace.zones[0].groupIds),['shape']);assert.deepEqual(normalize(replace.zones[1].groupIds),['options','color']);
 const removed=visual.editGoVisualGeometry(replace,{operation:'groups',zoneIds:['one'],groupIds:['shape'],mode:'remove'});
 assert.deepEqual(normalize(removed.zones[0].groupIds),[]);assert.equal(removed.groups.length,doc.groups.length);validate(removed);
 assert.throws(()=>visual.editGoVisualGeometry(doc,{operation:'groups',zoneIds:['one','missing'],groupIds:['color'],mode:'append'}),/ZONE_MISSING/);
 assert.throws(()=>visual.editGoVisualGeometry(doc,{operation:'groups',zoneIds:['one'],groupIds:['missing'],mode:'append'}),/GROUP_MISSING/);
 assert.equal(JSON.stringify(doc),before);assert.equal(items.length,3);assert.equal(catalog.memberships.length,3);
});
