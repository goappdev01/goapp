import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import path from 'node:path';
import {renderBookingGapUpgrade} from '../scripts/render-booking-gap-upgrade.mjs';
const ts=createRequire(path.join(process.cwd(),'package.json'))('typescript');
const compile=source=>transformSync(source,{loader:'ts',format:'cjs',target:'node22'}).code;
const plain=value=>JSON.parse(JSON.stringify(value));
const id='11111111-1111-4111-8111-111111111111';
function fixture(version=1){
  const calls=[],state={version,outage:false,phaseVersion:1,offerSchemaMissing:false,structureActive:false};
 const upstream={bearerHeader:auth=>/^Bearer \S+$/.test(auth??'')?{Authorization:auth}:{},supabaseRequest:async(url,init)=>{
  calls.push({url,init});
  if(url.endsWith('go_booking_gap_policy_version')){if(state.outage)throw new Error('Offline');return Response.json(state.version);}
  if(url.endsWith('go_booking_phase_policy_version'))return Response.json(state.phaseVersion);
  if(state.offerSchemaMissing&&/go_catalog_editor_discount_(quote|prices)$/.test(url))return Response.json({code:'PGRST202',message:'function not found'},{status:404});
  if(url.endsWith('go_negotiate_booking_selection')&&state.negotiationIssue)return Response.json(state.negotiationIssue,{status:409});
  return Response.json({ok:true});
 }};
 function load(file,imports={}){
  const scope={module:{exports:{}},Response,console,require:name=>name in imports?imports[name]:name==='node:crypto'?createRequire(import.meta.url)(name):(()=>{throw new Error('Unexpected import '+name);})()};
  scope.exports=scope.module.exports;
  vm.runInNewContext(compile(readFileSync(file,'utf8')),scope);return scope.module.exports;
 }
 const policy=load('src/lib/bookingGapPolicy.ts',{'./supabase':upstream});
 function route(file,method,route){
  const routes=new Map(),router={};for(const m of ['get','post','patch','delete','use'])router[m]=(...args)=>routes.set(m+':'+args[0],args.at(-1));
  load('src/routes/'+file+'.ts',{'express':{Router:()=>router},'../lib/supabase':upstream,'../lib/bookingGapPolicy':policy,
    '../middleware/requireAdmin':{requireAdmin:(_req,_res,next)=>next()},
    '../lib/bookingDesignSelections':{prepareBookingDesignNotes:async(_req,_res,_business,_services,notes)=>({ok:true,notes})},
    '../lib/catalogStructureActivation':{catalogStructureEditorEnabled:()=>state.structureActive}});
  return routes.get(method+':'+route);
 }
 const request=(body={},auth='Bearer isolated-caller')=>({body,query:{},params:{bookingId:id},header:key=>key==='authorization'?auth:undefined});
 const response=()=>({statusCode:200,value:null,status(n){this.statusCode=n;return this;},json(v){this.value=v;return this;},setHeader(){},type(){return this;},send(v){this.value=v;return this;}});
 return {state,calls,policy,route,request,response};
}
test('capability guard passes caller JWT and refuses missing/old/unavailable authority before a write',async()=>{
 for(const version of [1,0,null,{version:1}]){
  const f=fixture(version),res=f.response();let writes=0;
  if(await f.policy.requireBookingGapPolicy(f.request(),res))writes++;
  assert.equal(writes,version===1?1:0);assert.equal(res.statusCode,version===1?200:503);
  assert.equal(f.calls[0].init.headers.Authorization,'Bearer isolated-caller');assert.equal(f.calls[0].init.body,'{}');
 }
 const f=fixture();f.state.outage=true;const res=f.response();assert.equal(await f.policy.requireBookingGapPolicy(f.request(),res),false);assert.equal(res.statusCode,503);
});
test('timeline and catalog creation handlers fail closed on old SQL, without listening on another port',async()=>{
 for(const [file,route,body]of [['bookingTimeline','/bookings/timeline',{business_id:id,service_ids:[id],starts_at:'2035-01-08T10:00:00Z',request_key:'isolated'}],
 ['catalogAssociations','/bookings/catalog',{business_id:id,root_ids:[id],selected_ids:[],starts_at:'2035-01-08T10:00:00Z',request_key:'isolated',expected_quote:{}}]]){
  for(const version of [0,1]){const f=fixture(version),res=f.response();await f.route(file,'post',route)(f.request(body),res);
   assert.equal(res.statusCode,version===1?201:503);assert.equal(f.calls.length,version===1?3:1);
   if(version===1)assert.match(f.calls[2].url,/go_create_(timeline|catalog)_booking$/);
  }
  const f=fixture(),res=f.response();await f.route(file,'post',route)(f.request(body,''),res);assert.equal(res.statusCode,401);assert.equal(f.calls.length,0);
 }
});
test('restaurant party size reaches only the dedicated capacity RPCs',async()=>{
 const business='11111111-1111-4111-8111-111111111111';
 const service='22222222-2222-4222-8222-222222222222';
 const f=fixture();
 const availability=f.request();availability.query={business_id:business,service_ids:service,dateISO:'2035-01-08',party_size:'4'};
 let res=f.response();await f.route('bookingTimeline','get','/booking-availability')(availability,res);
 assert.equal(res.statusCode,200);assert.match(f.calls.at(-1).url,/go_restaurant_availability$/);
 assert.equal(JSON.parse(f.calls.at(-1).init.body).p_party_size,4);
 const booking={business_id:business,service_ids:[service],starts_at:'2035-01-08T10:00:00Z',request_key:'restaurant',party_size:4};
 res=f.response();await f.route('bookingTimeline','post','/bookings/timeline')(f.request(booking),res);
 assert.equal(res.statusCode,201);assert.match(f.calls.at(-1).url,/go_create_restaurant_timeline_booking$/);
 assert.equal(JSON.parse(f.calls.at(-1).init.body).p_party_size,4);
 const catalog={business_id:business,root_ids:[service],selected_ids:[],starts_at:'2035-01-08T10:00:00Z',request_key:'restaurant',expected_quote:{},party_size:4};
 res=f.response();await f.route('catalogAssociations','post','/bookings/catalog')(f.request(catalog),res);
 assert.equal(res.statusCode,201);assert.match(f.calls.at(-1).url,/go_create_restaurant_catalog_booking$/);
 assert.equal(JSON.parse(f.calls.at(-1).init.body).p_party_size,4);
 for(const bad of [0,41,1.5,'4']){
  const before=f.calls.length;res=f.response();await f.route('catalogAssociations','post','/bookings/catalog')(f.request({...catalog,party_size:bad}),res);
  assert.equal(res.statusCode,400);assert.equal(f.calls.length,before);
 }
});
test('offer quote and price routes forward validated conditions to the shared server engine and fail closed when unavailable',async()=>{
 const business='11111111-1111-4111-8111-111111111111',item='22222222-2222-4222-8222-222222222222',staff='33333333-3333-4333-8333-333333333333';
 const startsAt='2035-01-08T10:00:00.000Z',offerMembershipIds=['deal-2026'];
 const f=fixture(),quote={businessId:business,rootIds:[item],selectedIds:[],offerMembershipIds,startsAt:'2035-01-08T10:00:00Z',staffId:staff,partySize:4};
 f.state.structureActive=true;
 let res=f.response();await f.route('catalogAssociations','post','/booking-discounts/quote')(f.request(quote),res);
 assert.equal(res.statusCode,200);assert.equal(f.calls.at(-1).init.headers.Authorization,'Bearer isolated-caller');
 assert.deepEqual(JSON.parse(f.calls.at(-1).init.body),{p_business_id:business,p_root_ids:[item],p_selected_ids:[],p_offer_membership_ids:offerMembershipIds,p_starts_at:quote.startsAt,p_staff_id:staff,p_party_size:4});
 const prices={...quote,startsAt:[startsAt]};res=f.response();await f.route('catalogAssociations','post','/booking-discounts/prices')(f.request(prices),res);
 assert.equal(res.statusCode,200);assert.deepEqual(JSON.parse(f.calls.at(-1).init.body),{p_business_id:business,p_root_ids:[item],p_selected_ids:[],p_offer_membership_ids:offerMembershipIds,p_starts_at:[startsAt],p_staff_id:staff,p_party_size:4});
 const before=f.calls.length;res=f.response();await f.route('catalogAssociations','post','/booking-discounts/quote')(f.request({...quote,partySize:41}),res);
 assert.equal(res.statusCode,400);assert.equal(f.calls.length,before);
 f.state.offerSchemaMissing=true;res=f.response();await f.route('catalogAssociations','post','/booking-discounts/quote')(f.request(quote),res);
 assert.equal(res.statusCode,501);assert.equal(res.value.code,'CATALOG_OFFER_PRICING_UNAVAILABLE');assert.match(res.value.error,/precios de oferta/);
});
test('without structure activation existing catalogue, discounts and booking routes use only the installed legacy RPCs',async()=>{
 const f=fixture(),base={businessId:id,rootIds:[id],selectedIds:[],offerMembershipIds:[]},startsAt='2035-01-08T10:00:00.000Z';
 for(const [route,body,rpc,extra] of [
  ['/catalog/quote',base,'go_catalog_quote',{}],
  ['/booking-discounts/quote',{...base,startsAt,staffId:id,partySize:4},'go_booking_discount_quote',{p_starts_at:startsAt}],
  ['/booking-discounts/prices',{...base,startsAt:[startsAt],staffId:id,partySize:4},'go_booking_discount_prices',{p_starts_at:[startsAt]}],
 ]){
  const res=f.response();await f.route('catalogAssociations','post',route)(f.request(body),res);
  assert.equal(res.statusCode,200);assert.ok(f.calls.at(-1).url.endsWith('/'+rpc));
  assert.deepEqual(JSON.parse(f.calls.at(-1).init.body),{p_business_id:id,p_root_ids:[id],p_selected_ids:[],...extra});
 }
 const res=f.response();await f.route('catalogAssociations','post','/bookings/catalog')(f.request({business_id:id,root_ids:[id],selected_ids:[],starts_at:startsAt,request_key:'legacy-no-migration',expected_quote:{serviceIds:[id]}}),res);
 assert.equal(res.statusCode,201);assert.ok(f.calls.at(-1).url.endsWith('/go_create_catalog_booking'));
 assert.ok(f.calls.every(call=>!call.url.includes('go_catalog_editor_')),'no dependency on uninstalled SQL');
});
test('inactive structure rejects explicit offer selection and creation without downgrading the requested conditions',async()=>{
 const f=fixture(),base={businessId:id,rootIds:[id],selectedIds:[],offerMembershipIds:['offer-v1']},startsAt='2035-01-08T10:00:00.000Z';
 for(const [route,body] of [['/catalog/quote',base],['/booking-discounts/quote',{...base,startsAt}],['/booking-discounts/prices',{...base,startsAt:[startsAt]}],
  ['/bookings/catalog',{business_id:id,root_ids:[id],selected_ids:[],starts_at:startsAt,request_key:'offered',expected_quote:{editorOfferMembershipIds:['offer-v1']}}]]){
  const res=f.response();await f.route('catalogAssociations','post',route)(f.request(body),res);
  assert.equal(res.statusCode,503);assert.equal(res.value.code,'CATALOG_EDITOR_NOT_ACTIVE');
 }
 assert.equal(f.calls.length,0,'no pricing downgrade and no write');
});
test('negotiation requires gap authority for all time-changing decisions, while cancel/reject remain available',async()=>{
 for(const operation of ['propose','counter','accept','confirm','cancel','reject']){
  const f=fixture(0),res=f.response();await f.route('bookingNegotiation','post','/bookings/:bookingId/change')(f.request({operation,expectedRevision:0,dateISO:'2035-01-08',time:'10:00'}),res);
  const cancel=['cancel','reject'].includes(operation);assert.equal(res.statusCode,cancel?200:503);
  assert.equal(f.calls.some(c=>c.url.endsWith('go_negotiate_booking_selection')),cancel);
 }
});
test('change availability forwards only the booking ID, selection and caller JWT to the scoped RPC',async()=>{
 const f=fixture(),req=f.request();req.query={business_id:id,service_ids:id,dateISO:'2035-01-08',change_booking_id:id,party_size:'4'};
 const res=f.response();await f.route('bookingTimeline','get','/booking-availability')(req,res);
 assert.equal(res.statusCode,200);const call=f.calls.at(-1);
 assert.match(call.url,/go_booking_change_availability$/);assert.equal(call.init.headers.Authorization,'Bearer isolated-caller');
 assert.deepEqual(JSON.parse(call.init.body),{p_booking_id:id,p_service_ids:[id],p_staff_id:null,p_date_iso:'2035-01-08',p_days:1,p_dates_only:false,p_step_minutes:1});
 const bad=f.request();bad.query={...req.query,change_booking_id:'foreign-local-id'};const denied=f.response();
 await f.route('bookingTimeline','get','/booking-availability')(bad,denied);assert.equal(denied.statusCode,400);
});
test('table-only change availability accepts no service, staff or party input and keeps the original booking as authority',async()=>{
 const f=fixture(),req=f.request();req.query={business_id:id,service_ids:'',dateISO:'2035-01-08',change_booking_id:id,datesOnly:'true'};
 const res=f.response();await f.route('bookingTimeline','get','/booking-availability')(req,res);
 assert.equal(res.statusCode,200);assert.deepEqual(JSON.parse(f.calls.at(-1).init.body),{
  p_booking_id:id,p_service_ids:[],p_staff_id:null,p_date_iso:'2035-01-08',p_days:1,p_dates_only:true,p_step_minutes:1,
 });
 for(const patch of [{change_booking_id:undefined},{party_size:'4'},{staff_id:id}]){
  const invalid=f.request();invalid.query={...req.query,...patch};const rejected=f.response();await f.route('bookingTimeline','get','/booking-availability')(invalid,rejected);
  assert.equal(rejected.statusCode,400);assert.equal(f.calls.length,1);
 }
});
test('changed selection reaches the negotiation RPC without a client-chosen exclusion',async()=>{
 const f=fixture(),selection={serviceIds:[id],staffId:null,durationMinutes:30,catalogSnapshot:{rootIds:[id],selectedAssociationIds:[]}};
 const req=f.request({operation:'propose',expectedRevision:0,dateISO:'2035-01-08',time:'10:00',selection,acceptFinancialTerms:true});
 const res=f.response();await f.route('bookingNegotiation','post','/bookings/:bookingId/change')(req,res);
 assert.equal(res.statusCode,200);const call=f.calls.at(-1),body=JSON.parse(call.init.body);
 assert.match(call.url,/go_negotiate_booking_selection$/);assert.deepEqual(body.p_selection,selection);
 assert.equal('p_exclude' in body,false);assert.equal(body.p_booking_id,id);
});
test('a changed selection reports real resource and restaurant capacity conflicts without losing the original',async()=>{
 for(const issue of [{code:'23P01',message:'BOOKING_RESOURCE_CONFLICT'},
  {code:'PT409',message:'RESTAURANT_CAPACITY_UNAVAILABLE'}]){
  const f=fixture(),res=f.response();f.state.negotiationIssue=issue;
  await f.route('bookingNegotiation','post','/bookings/:bookingId/change')(f.request({operation:'accept',expectedRevision:1,proposalId:id,acceptFinancialTerms:true}),res);
  assert.equal(res.statusCode,409);assert.equal(res.value.code,issue.message);
  assert.match(res.value.error,/reserva original se conserva/);
 }
});
test('existing management validator accepts only explicit boolean/whole-minute authorizations and discards spoofed audit identity',()=>{
 const text=readFileSync('src/routes/management.ts','utf8'),ast=ts.createSourceFile('management.ts',text,ts.ScriptTarget.Latest,true);
 const declarations=ast.statements.filter(n=>ts.isFunctionDeclaration(n)&&['validate','validTimezone'].includes(n.name?.text)||ts.isVariableStatement(n)&&n.declarationList.declarations.some(d=>d.name.getText(ast)==='fields'));
 const scope={module:{exports:{}}};scope.exports=scope.module.exports;vm.runInNewContext(compile(declarations.map(n=>n.getText(ast)).join('\n')+'\nmodule.exports=validate;'),scope);
 const validate=scope.module.exports;
 const policy={allowLastMinuteGaps:true,lastMinuteMinutes:17*60,authorizedBy:'spoofed',authorizedAt:'fake'};
 assert.deepEqual(plain(validate('staff',{ui_metadata:{serviceIds:[id],gapPolicy:policy}},false)),{ui_metadata:{serviceIds:[id],gapPolicy:{allowLastMinuteGaps:true,lastMinuteMinutes:1020}}});
 for(const patch of [{lastMinuteMinutes:0},{lastMinuteMinutes:1.5},{lastMinuteMinutes:525601},{lastMinuteMinutes:'60'},{allowLastMinuteGaps:'true'}])assert.equal(validate('staff',{ui_metadata:{gapPolicy:{...policy,...patch}}},false),null);
});
test('upgrade is one atomic transaction derived from the canonical definitions, with no booking data migration',()=>{
 const sql=renderBookingGapUpgrade();assert.equal((sql.match(/^begin;$/gm)||[]).length,1);assert.equal((sql.match(/^commit;$/gm)||[]).length,1);
 for(const name of ['plan','availability','lock_configuration'])assert.equal((sql.match(new RegExp('create or replace function go_booking_timeline_private\\.'+name+'\\(','g'))||[]).length,1);
 assert.match(sql,/go_booking_timeline_private\.gap_admission\(p_business,p_start,result,p_exclude\)/);
 assert.doesNotMatch(sql,/^\s*(update|delete from|insert into|truncate) public\./im);assert.match(sql,/notify pgrst, 'reload schema'/);
});

test('new phase policy is required before writes; cancellation and rejection still work on an old server',async()=>{
 for(const phaseVersion of [0,null,{version:1}]){
  const f=fixture();f.state.phaseVersion=phaseVersion;const res=f.response();
  assert.equal(await f.policy.requireBookingGapPolicy(f.request(),res),false);assert.equal(res.statusCode,503);assert.equal(res.value.code,'BOOKING_PHASE_POLICY_UNAVAILABLE');assert.equal(f.calls.length,2);
 }
 for(const operation of ['cancel','reject']){const f=fixture(),res=f.response();f.state.phaseVersion=0;await f.route('bookingNegotiation','post','/bookings/:bookingId/change')(f.request({operation,expectedRevision:0}),res);assert.equal(res.statusCode,200);assert.equal(f.calls.length,1);assert.match(f.calls[0].url,/go_negotiate_booking_selection$/);}
});
test('professional capacity route authenticates, forwards only validated IDs and preserves SQL authorization denial',async()=>{
 const f=fixture(),req=f.request();req.query={business_id:id,staff_id:id,dateISO:'2035-01-08'};const res=f.response();
 await f.route('bookingTimeline','get','/booking-professional-capacity')(req,res);assert.equal(res.statusCode,200);assert.equal(f.calls.length,1);assert.match(f.calls[0].url,/go_booking_professional_capacity$/);assert.equal(f.calls[0].init.headers.Authorization,'Bearer isolated-caller');assert.deepEqual(JSON.parse(f.calls[0].init.body),{p_business_id:id,p_staff_id:id,p_date_iso:'2035-01-08'});
 const bad=f.request();bad.query={...req.query,staff_id:'foreign-local-name'};const rejected=f.response();await f.route('bookingTimeline','get','/booking-professional-capacity')(bad,rejected);assert.equal(rejected.statusCode,400);assert.equal(f.calls.length,1);
 const anonymous=f.request({},'');anonymous.query=req.query;const denied=f.response();await f.route('bookingTimeline','get','/booking-professional-capacity')(anonymous,denied);assert.equal(denied.statusCode,401);assert.equal(f.calls.length,1);
});
