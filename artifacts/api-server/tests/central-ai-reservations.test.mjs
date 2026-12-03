import test from 'node:test';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import vm from 'node:vm';import fs from 'node:fs';import {fileURLToPath} from 'node:url';import path from 'node:path';
const root=fileURLToPath(new URL('../../../',import.meta.url)),require=createRequire(new URL('../../go-app-mobile/package.json',import.meta.url));
const ts=require('typescript');
function load(file,imports,globals){const context={exports:{},Date:class extends Date { constructor(...args){super(...(args.length?args:['2026-12-01T12:00:00Z']));} static now(){return Date.parse('2026-12-01T12:00:00Z');} },Intl,URL,URLSearchParams,Error,console,setTimeout,clearTimeout,Promise,Buffer,AbortController,AbortSignal,...globals,
 require:name=>{if(name in imports)return imports[name];throw Error('Unexpected '+name);}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,context);return context.exports;}
const B='11111111-1111-4111-8111-111111111111',S='22222222-2222-4222-8222-222222222222',R='33333333-3333-4333-8333-333333333333',K='44444444-4444-4444-8444-444444444444';
function fixture(){const calls=[],ledger=[],providers=[],reserved=new Set();let restaurant=false,proposal=null,exhausted=false,unknown=false,openingError=0,providerReply=null,canonicalStatus='PENDING',slotOverride=null,serviceOverride=null,businessAllowed=true,quoteHandler=null;
 const secret='local-only-ledger-fixture'.repeat(4),authorization='Bearer local-only-caller';
 const globals={process:{env:{SUPABASE_URL:'https://auth.invalid',SUPABASE_PUBLISHABLE_KEY:'local-public-key',OPENAI_API_KEY:'local-only-provider-secret',OPENAI_PROJECT_ID:'proj_LocalTest',OPENAI_ORGANIZATION_ID:'org-LocalTest',GO_CENTRAL_AI_ENABLED:'true',GO_CENTRAL_AI_TEST_MODE:'true',GO_CENTRAL_AI_MODEL:'gpt-5.4-mini',GO_CENTRAL_AI_LEDGER_SECRET:secret,PORT:'8123'}},fetch:async(url,init)=>{
  const body=init.body?JSON.parse(init.body):null;const target=String(url);
  if(target.includes('/rpc/go_ai_test_control')){assert.equal(body.p_secret,secret);ledger.push(body);
   const p=body.p_payload;switch(body.p_operation){
    case 'status':return Response.json({enabled:true,authorizedBusinesses:businessAllowed?[B]:[],remainingMicroUsd:3900000});
    case 'invalidate':if(proposal?.status==='submitting')return Response.json({message:'AI_CONCURRENT_REQUEST'},{status:400});proposal=null;break;
    case 'reserve':if(exhausted)return Response.json({message:'AI_BUDGET_EXHAUSTED'},{status:403});if(reserved.has(p.id))return Response.json({message:'AI_REQUEST_EXISTS'},{status:409});reserved.add(p.id);break;
    case 'prepare':proposal={...p,status:'prepared'};break;
    case 'claim':if(!proposal||proposal.id!==p.id)return Response.json({message:'AI_PROPOSAL_STALE'},{status:409});
     if(proposal.status==='submitted')return Response.json({status:'submitted',bookingId:K,bookingStatus:'PENDING'});
     proposal.status='submitting';return Response.json({status:'submitting',command:proposal.command});
    case 'submitted':proposal.status='submitted';break;
    case 'rejected':proposal=null;break;
    case 'settle':return Response.json({chargedMicroUsd:p.certain?p.cost:200000,remainingMicroUsd:3700000});
   }return Response.json({});
  }
  if(target.startsWith('https://api.openai.com/')){providers.push(body);assert.equal(init.headers.Authorization,'Bearer local-only-provider-secret');
   assert.equal(init.headers['OpenAI-Project'],'proj_LocalTest');assert.equal(init.headers['OpenAI-Organization'],'org-LocalTest');
   if(unknown)throw Error('provider connection lost');
   if(providerReply)return Response.json(typeof providerReply==='function'?providerReply(body,providers.length):providerReply);
   const count=providers.length;
   return Response.json({status:'completed',usage:{input_tokens:200,output_tokens:30},output:[{type:'function_call',name:count===1?'read_catalog':count===2?'read_availability':'prepare_booking',call_id:'call_'+count,
    arguments:JSON.stringify(count===1?{query:''}:{business_id:B,service_ids:[S],date:'2026-12-02',staff_id:null,...(count===3?{starts_at:'2026-12-02T09:00:00Z'}:{})})}]});
  }
  assert.ok(target.startsWith('http://127.0.0.1:8123/api/supabase/'),'No arbitrary external GO/tool URL');assert.equal(init.headers.Authorization,authorization);calls.push({url:target,body});
  if(target.endsWith('/businesses'))return Response.json([{id:B,name:restaurant?'La Huerta':'Peluquería María',verified:true,booking_enabled:true,timezone:'Europe/Madrid',ui_metadata:{category:restaurant?'restaurante':'peluqueria'}}]);
  if(target.includes('/staff?'))return Response.json([{id:K,display_name:'Rosa',active:true}]);
  if(target.endsWith('/services'))return Response.json(serviceOverride??[{id:S,name:'Corte',active:true,duration_minutes:30,price:12,currency:'EUR'}]);
  if(target.endsWith('/catalog/quote'))return Response.json(quoteHandler?quoteHandler(body):{ready:true,serviceIds:[S],lines:[{name:'Corte'}],totalPrice:12,currency:'EUR'});
  if(target.endsWith('/spaces/incidents/incident-1/context'))return Response.json({incident:{id:'incident-1',spaceId:'space-private',roomId:'salon',number:1,title:'Grieta',description:'Pared',status:'pendiente',priority:'alta'}});
  if(target.includes('/booking-availability?'))return Response.json({timezone:'Europe/Madrid',slots:slotOverride??[
   {startsAt:'2026-12-02T09:00:00Z',endsAt:'2026-12-02T09:30:00Z',staffId:new URL(target).searchParams.get('staff_id')},
   {startsAt:'2026-12-02T10:30:00Z',endsAt:'2026-12-02T11:00:00Z',staffId:null}]});
  if(target.endsWith('/bookings/catalog')){if(openingError)return Response.json({error:'Horario ocupado'},{status:openingError});return Response.json([{id:K,status:canonicalStatus}],{status:201});}
  throw Error('Unexpected request');
 }};
 const supabase=load('artifacts/api-server/src/lib/supabase.ts',{},globals);
 const parser=load('lib/api-zod/src/booking-assistant.ts',{zod:require('zod')},globals);
 const contract={...load('lib/api-zod/src/central-assistant.ts',{zod:require('zod')},globals),...parser,...load('lib/api-zod/src/task-creation.ts',{'./booking-assistant':parser},globals),...load('lib/api-zod/src/module-publication.ts',{},globals)};
 globals.process.env.GO_CENTRAL_AI_BOOKINGS_ENABLED='true';
 const budget=load('artifacts/api-server/src/lib/centralAiBudget.ts',{'node:crypto':require('node:crypto'),'./supabase':supabase},globals);
 const tools=load('artifacts/api-server/src/lib/centralAiBookingTools.ts',{'node:crypto':require('node:crypto'),'./supabase':supabase,'./centralAiBudget':budget,'@workspace/api-zod':contract},globals);
 const spaceTools=load('artifacts/api-server/src/lib/centralAiSpaceTools.ts',{'./centralAiBookingTools':tools,'@workspace/api-zod':contract},globals);
 const temporal=load('artifacts/api-server/src/lib/centralAiTemporal.ts',{},globals);
 const boardTools=load('artifacts/api-server/src/lib/centralAiBoardTools.ts',{'zod':require('zod'),'./centralAiBookingTools':tools,'@workspace/api-zod':contract},globals);
 const response=load('artifacts/api-server/src/lib/centralAiResponse.ts',{'@workspace/api-zod':contract,'./aiUsage':{fetchMeasuredAi:(url,init,options)=>{options.onProviderStart?.();return globals.fetch(url,init);}},'./centralAiBudget':budget,'./centralAiBookingTools':tools,'./centralAiSpaceTools':spaceTools,'./centralAiBoardTools':boardTools,'./centralAiTemporal':temporal},globals);
 return {calls,ledger,providers,budget,tools,response,authorization,setRestaurant:()=>{restaurant=true;},setBookingsEnabled:value=>{globals.process.env.GO_CENTRAL_AI_BOOKINGS_ENABLED=value;},setExhausted:v=>exhausted=v,setUnknown:v=>unknown=v,setOpeningError:v=>openingError=v,setReply:v=>providerReply=v,setSlots:v=>slotOverride=v,setServices:v=>serviceOverride=v,setCanonicalStatus:v=>canonicalStatus=v,setBusinessAllowed:v=>businessAllowed=v,setQuoteHandler:v=>quoteHandler=v};
}

test('conversation keeps read-only catalogue tools when booking execution is disabled',async()=>{
 const f=fixture();f.setBookingsEnabled('false');
 f.setReply({status:'completed',usage:{input_tokens:100,output_tokens:10},output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'Podemos conversar. Las reservas siguen deshabilitadas.'}]}]});
 const reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'Hola'}],new AbortController().signal,R);
 assert.ok(reply.answer.includes('Podemos conversar'));assert.equal(f.providers.length,1);assert.equal(f.providers[0].tools.map(t=>t.name).join(','),'read_catalog,read_services,read_availability');
 assert.equal(f.calls.length,0);
 const catalog=await f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal).run('read_catalog','{"query":""}');assert.equal(catalog.businesses.length,1);
 await assert.rejects(()=>f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal).run('prepare_booking','{}'),/no está habilitada/);
 await assert.rejects(()=>f.tools.confirmCentralBooking(f.authorization,K),/no están habilitadas/);
 assert.equal(f.ledger.some(entry=>entry.p_operation==='claim'),false);
});

test('selected GO Espacios incident is read through GO authorization and cannot write from AI',async()=>{
 const f=fixture();f.setBookingsEnabled('false');
 f.setReply((_body,count)=>count===1?{status:'completed',usage:{input_tokens:120,output_tokens:16},output:[
  {type:'function_call',name:'read_space_context',call_id:'space-1',arguments:'{}'}]}:
  {status:'completed',usage:{input_tokens:150,output_tokens:20},output:[{type:'message',role:'assistant',content:[
   {type:'output_text',text:'La incidencia sigue pendiente. Puedo sugerir una actuación; no he modificado nada.'}]}]});
 const reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'¿Qué ocurre con esta incidencia?'}],
  new AbortController().signal,R,'Europe/Madrid','incident-1');
 assert.match(reply.answer,/no he modificado nada/i);
 assert.ok(f.providers[0].tools.some(tool=>tool.name==='read_space_context'));
 assert.equal(f.calls.filter(call=>call.url.endsWith('/spaces/incidents/incident-1/context')).length,1);
 assert.equal(f.calls.filter(call=>call.body).length,0);
});

test('server time context crosses month, year and daylight-saving changes without asking for tomorrow',()=>{
 const t=load('artifacts/api-server/src/lib/centralAiTemporal.ts',{},{});
 assert.equal(t.centralAiTimeZone('Europe/Madrid'),'Europe/Madrid');assert.equal(t.centralAiTimeZone('Mars/Unknown'),null);
 const year=t.centralAiTemporalContext(new Date('2026-12-31T23:30:00Z'),'Europe/Madrid');
 assert.match(year,/Hoy 2027-01-01, mañana 2027-01-02, pasado mañana 2027-01-03/);
 assert.match(year,/próximo lunes 2027-01-04/);
 const dst=t.centralAiTemporalContext(new Date('2026-03-29T00:30:00Z'),'Europe/Madrid');
 assert.match(dst,/Dentro de dos horas: 2026-03-29T02:30:00.000Z UTC/);
 assert.match(dst,/04:30 en Europe\/Madrid/);
});

test('accent and one-character variants identify a single published business without exposing a full catalogue',async()=>{
 const f=fixture(),tool=f.tools.centralBookingTools(f.authorization,R,[],new AbortController().signal);
 for(const query of ['Peluqueria Maria','Maria','Mara']){
  const result=await tool.run('read_catalog',JSON.stringify({query}));
  assert.equal(result.source,'REAL');assert.equal(result.businesses.length,1);assert.equal(result.businesses[0].name,'Peluquería María');
 }
 assert.equal((await tool.run('read_catalog',JSON.stringify({query:'Negocio inexistente'}))).businesses.length,0);
 const services=await tool.run('read_services',JSON.stringify({business_id:B,query:'corte'}));
 assert.equal(services.services.length,1);assert.equal(services.services[0].name,'Corte');
 await assert.rejects(()=>tool.run('read_services',JSON.stringify({business_id:K,query:'corte'})));
});

test('read-only availability offers one real slot and price without a second model call or execution',async()=>{
 const f=fixture();f.setBookingsEnabled('false');
 const args={business_id:B,service_ids:[S],date:'2026-12-02',staff_id:null,time_from:'09:00',time_to:'11:59'};
 const tool=f.tools.centralBookingTools(f.authorization,R,[],new AbortController().signal);
 const result=await tool.run('read_availability',JSON.stringify(args));
 assert.equal(result.source,'REAL');assert.equal(result.recommended.startsAt,'2026-12-02T09:00:00Z');assert.equal(result.total,12);
 assert.equal(result.reservationCreated,false);assert.equal(f.calls.some(call=>call.url.endsWith('/bookings/catalog')),false);
 await assert.rejects(()=>tool.run('prepare_booking',JSON.stringify({...args,starts_at:result.recommended.startsAt})),/no está habilitada/);
 f.setReply({status:'completed',usage:{input_tokens:100,output_tokens:20},output:[{type:'function_call',name:'read_availability',call_id:'slot',arguments:JSON.stringify(args)}]});
 const answer=await f.response.respondCentral(f.authorization,[{role:'user',text:'¿Hay hueco para mañana?'}],new AbortController().signal,R,'Europe/Madrid');
 assert.match(answer.answer,/Te propongo/);assert.match(answer.answer,/Peluquería María/);assert.match(answer.answer,/12.00 EUR/);
 assert.match(answer.answer,/no una reserva/);assert.equal(f.providers.length,1);
 assert.match(f.providers[0].instructions,/Zona del usuario: Europe\/Madrid/);
 assert.equal(f.calls.some(call=>call.url.endsWith('/bookings/catalog')),false);
});

test('a sufficiently defined request resolves through business, service and live availability to one suggestion',async()=>{
 const f=fixture();f.setBookingsEnabled('false');
 const args={business_id:B,service_ids:[S],date:'2026-12-02',staff_id:null,time_from:'09:00',time_to:'11:59'};
 const requests=[['read_catalog',{query:'Peluqueria Maria'}],['read_services',{business_id:B,query:'corte'}],['read_availability',args]];
 f.setReply((_body,count)=>({status:'completed',usage:{input_tokens:100,output_tokens:20},
  output:[{type:'function_call',name:requests[count-1][0],call_id:'call_'+count,arguments:JSON.stringify(requests[count-1][1])}]}));
 const result=await f.response.respondCentral(f.authorization,[{role:'user',text:'Quiero cortarme el pelo el 2 de diciembre por la mañana en Peluquería María'}],new AbortController().signal,R,'Europe/Madrid');
 assert.equal(f.providers.length,3);assert.match(result.answer,/Te propongo/);assert.match(result.answer,/Peluquería María/);
 assert.match(result.answer,/Corte/);assert.match(result.answer,/12.00 EUR/);
 assert.equal(f.calls.some(call=>call.url.endsWith('/bookings/catalog')),false);
});

test('a later alternative reuses conversation context and requests a later real slot',async()=>{
 const f=fixture();f.setBookingsEnabled('false');
 f.setReply({status:'completed',usage:{input_tokens:100,output_tokens:20},output:[{type:'function_call',name:'read_availability',call_id:'later',
  arguments:JSON.stringify({business_id:B,service_ids:[S],date:'2026-12-02',staff_id:null,time_from:'10:01',time_to:null})}]});
 const reply=await f.response.respondCentral(f.authorization,[
  {role:'user',text:'Quiero cortarme el pelo el 2 de diciembre en Peluquería María'},
  {role:'assistant',text:'Te propongo a las 10:00 en Peluquería María. Es un hueco consultado, no una reserva: GO IA todavía no puede confirmarla.'},
  {role:'user',text:'No, mejor un poco más tarde'},
 ],new AbortController().signal,R,'Europe/Madrid');
 assert.match(reply.answer,/11:30/);assert.equal(f.providers.length,1);
 assert.equal(f.providers[0].input.length,3);assert.equal(f.providers[0].input[0].content.includes('Peluquería María'),true);
});

test('read-only mode rejects a provider claim that a requested list confirmed a booking',async()=>{
 const f=fixture();f.setBookingsEnabled('false');
 const args={business_id:B,service_ids:[S],date:'2026-12-02',staff_id:null,time_from:null,time_to:null};
 f.setReply((_body,count)=>count===1?{status:'completed',usage:{input_tokens:100,output_tokens:20},output:[{type:'function_call',name:'read_availability',call_id:'slot',arguments:JSON.stringify(args)}]}
   :{status:'completed',usage:{input_tokens:120,output_tokens:20},output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'Ya está confirmada tu reserva.'}]}]});
 const answer=await f.response.respondCentral(f.authorization,[{role:'user',text:'Muéstrame varias opciones'}],new AbortController().signal,R,'Europe/Madrid');
 assert.match(answer.answer,/No se ha realizado ninguna reserva/);assert.equal(f.providers.length,2);
});

test('a plain yes to a read-only suggestion never spends tokens or writes a booking',async()=>{
 const f=fixture();f.setBookingsEnabled('false');
 const reply=await f.response.respondCentral(f.authorization,[
  {role:'user',text:'Quiero un corte mañana'},
  {role:'assistant',text:'Te propongo mañana a las once. Es un hueco consultado, no una reserva: GO IA todavía no puede confirmarla.'},
  {role:'user',text:'Sí'},
 ],new AbortController().signal,R,'Europe/Madrid');
 assert.match(reply.answer,/no puedo ejecutar ni confirmar reservas/);
 assert.equal(f.providers.length,0);assert.equal(f.ledger.some(entry=>entry.p_operation==='reserve'),false);
 assert.equal(f.calls.some(call=>call.url.endsWith('/bookings/catalog')),false);
});

test('a DEMO request never silently substitutes a real establishment or spends tokens',async()=>{
 const f=fixture();f.setBookingsEnabled('false');
 const reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'Busca una cita en Peluquería María DEMO'}],new AbortController().signal,R,'Europe/Madrid');
 assert.match(reply.answer,/cuenta propietaria/);assert.equal(f.providers.length,0);assert.equal(f.calls.length,0);
});
test('natural-language tool loop prepares real GO-route data; only explicit confirmation writes, with stable idempotency and truthful PENDING',async()=>{
 const f=fixture(),reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'Reserva un corte el 2 de diciembre a las 10 en mi establecimiento autorizado'}],new AbortController().signal,R);
 assert.equal(f.providers.length,2);assert.equal(reply.metrics.actualMicroUsd,570);assert.equal(reply.proposal.summary.total,12);
 assert.equal(f.calls.filter(c=>c.url.endsWith('/bookings/catalog')).length,0);
 assert.equal(f.ledger.filter(r=>r.p_operation==='reserve').length,1);
 for(const body of f.providers){assert.equal(body.model,'gpt-5.4-mini');assert.equal(body.store,false);assert.equal(body.service_tier,'default');assert.equal(body.max_output_tokens,1200);
  assert.equal(body.tools.map(t=>t.name).join(','),'read_catalog,read_services,read_availability,prepare_booking');assert.equal(body.parallel_tool_calls,false);}
 const result=await f.tools.confirmCentralBooking(f.authorization,reply.proposal.id);assert.equal(result.status,'PENDING');
 await f.tools.confirmCentralBooking(f.authorization,reply.proposal.id);
 const writes=f.calls.filter(c=>c.url.endsWith('/bookings/catalog'));assert.equal(writes.length,1);assert.equal(writes[0].body.request_key,'central_'+reply.proposal.id);
 assert.equal(writes[0].body.customer_id,undefined,'Never impersonate another customer');
});
test('exhausted cumulative budget prevents every provider call; no fallback or automatic retry',async()=>{
 const f=fixture();f.setExhausted(true);await assert.rejects(()=>f.response.respondCentral(f.authorization,[{role:'user',text:'Hola'}],new AbortController().signal,R),/límite acumulado/);assert.equal(f.providers.length,0);
});
test('unknown provider outcome retains maximum reservation; missing usage is not treated as zero cost',async()=>{
 for(const absentUsage of [false,true]){const f=fixture();if(absentUsage)f.setReply({status:'completed',output:[]});else f.setUnknown(true);
  await assert.rejects(()=>f.response.respondCentral(f.authorization,[{role:'user',text:'Hola'}],new AbortController().signal,R));
  const settlement=f.ledger.find(r=>r.p_operation==='settle');assert.equal(settlement.p_payload.certain,false);assert.equal(f.providers.length,1);}
});
test('correction cancels previous draft even before a blocked inference; foreign business IDs never reach GO',async()=>{
 const f=fixture(),reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'Quiero reservar'}],new AbortController().signal,R);
 f.setExhausted(true);await assert.rejects(()=>f.response.respondCentral(f.authorization,[{role:'user',text:'Mejor otro día'}],new AbortController().signal,S));
 await assert.rejects(()=>f.tools.confirmCentralBooking(f.authorization,reply.proposal.id));
 assert.equal(f.calls.filter(c=>c.url.endsWith('/bookings/catalog')).length,0);
 const tool=f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal),before=f.calls.length;
 await assert.rejects(()=>tool.run('prepare_booking',JSON.stringify({business_id:K,service_ids:[S],date:'2026-12-02',staff_id:null,starts_at:'2026-12-02T09:00:00Z'})));assert.equal(f.calls.length,before);
 await assert.rejects(()=>tool.run('execute_booking','{}'));
});
test('definite canonical rejection invalidates draft, uncertain submission retains same command for retry',async()=>{
 for(const status of [409,503]){const f=fixture(),reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'Reservar'}],new AbortController().signal,R);
  f.setOpeningError(status);await assert.rejects(()=>f.tools.confirmCentralBooking(f.authorization,reply.proposal.id));
  assert.equal(f.ledger.some(r=>r.p_operation==='rejected'),status===409);
  if(status===503){f.setOpeningError(0);await f.tools.confirmCentralBooking(f.authorization,reply.proposal.id);
   const commands=f.calls.filter(c=>c.url.endsWith('/bookings/catalog')).map(c=>c.body.request_key);assert.equal(commands[0],commands[1]);}}
});


test('activity lookup finds a published restaurant by category and checks the requested party size through confirmation',async()=>{
 const f=fixture();f.setRestaurant();const tool=f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal);
 const catalog=await tool.run('read_catalog',JSON.stringify({query:'',activity:'restaurante'}));
 assert.equal(catalog.businesses[0].name,'La Huerta');
 assert.equal((await tool.run('read_catalog',JSON.stringify({query:'peluquería'}))).businesses.length,0);
 const services=await tool.run('read_services',JSON.stringify({business_id:B,query:''}));
 assert.equal(services.staff.length,0);
 const args={business_id:B,service_ids:[S],date:'2026-12-02',staff_id:null};
 await assert.rejects(()=>tool.run('read_availability',JSON.stringify(args)),/comensales/);
 const availability=await tool.run('read_availability',JSON.stringify({...args,party_size:4}));
 assert.equal(availability.recommended.staffId,null);assert.equal(availability.partySize,4);
 assert.equal(new URL(f.calls.find(c=>c.url.includes('/booking-availability')).url).searchParams.get('party_size'),'4');
 const prepared=await tool.run('prepare_booking',JSON.stringify({...args,party_size:4,starts_at:availability.recommended.startsAt}));
 assert.equal(prepared.proposal.summary.partySize,4);assert.equal(prepared.proposal.summary.professional,undefined);
 assert.equal(f.calls.filter(c=>c.url.endsWith('/bookings/catalog')).length,0);
 await f.tools.confirmCentralBooking(f.authorization,prepared.proposal.id);
 const write=f.calls.find(c=>c.url.endsWith('/bookings/catalog'));
 assert.equal(write.body.party_size,4);assert.equal(write.body.staff_id,null);
});

const exactContext=()=>({intent:'reserve',requested:{date:'2026-12-02',timeFrom:'10:00',timeTo:'10:00'},business:{id:B,name:'Peluquería María',activity:'peluqueria',timezone:'Europe/Madrid'},services:[{id:S,name:'Corte',durationMinutes:30,price:12,currency:'EUR'}],selection:{business_id:B,service_ids:[S],selected_ids:[],date:'2026-12-02',staff_id:null,party_size:null,time_from:'10:00',time_to:'10:00'}});
const callReply=(name,args)=>({status:'completed',usage:{input_tokens:100,output_tokens:20},output:[{type:'function_call',name,call_id:'step',arguments:JSON.stringify(args)}]});

test('specific time overrides the model first-slot search and completes a proposal without a navigation screen',async()=>{
 const f=fixture(),context=exactContext();
 f.setReply(callReply('read_availability',{...context.selection,time_from:null,time_to:null}));
 const reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'Resérvame mañana a las 10 en esa peluquería'}],new AbortController().signal,R,'Europe/Madrid',undefined,undefined,context);
 assert.equal(reply.proposal.summary.startsAt,'2026-12-02T09:00:00Z');assert.equal(f.providers.length,1);
 assert.equal(reply.bookingContext.selection.service_ids[0],S);assert.equal(reply.bookingContext.requested.timeFrom,'10:00');
 assert.ok(f.providers[0].input[0].content.includes(B));assert.equal(f.calls.some(c=>c.url.endsWith('/bookings/catalog')),false);
});

test('an occupied exact time offers nearest real alternatives, never substitutes or prepares one',async()=>{
 const f=fixture(),context=exactContext();f.setSlots([{startsAt:'2026-12-02T10:30:00Z',endsAt:'2026-12-02T11:00:00Z',staffId:null},{startsAt:'2026-12-02T10:30:00Z',endsAt:'2026-12-02T11:00:00Z',staffId:K},{startsAt:'2026-12-02T08:30:00Z',endsAt:'2026-12-02T09:00:00Z',staffId:null}]);
 f.setReply(callReply('read_availability',{...context.selection,time_from:null,time_to:null}));
 const reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'Quiero reservar el 2 de diciembre a las 10'}],new AbortController().signal,R,'Europe/Madrid',undefined,undefined,context);
 assert.match(reply.answer,/No hay hueco a las 10:00/);assert.match(reply.answer,/09:30, 11:30/);assert.equal(reply.proposal,undefined);
 assert.equal(f.providers.length,1);assert.equal(f.ledger.some(e=>e.p_operation==='prepare'),false);
});

test('a correction preserves business and service, changes only the requested time and invalidates the old proposal',async()=>{
 const f=fixture(),context=exactContext();f.setReply(callReply('read_availability',{...context.selection,time_from:'10:00',time_to:'10:00'}));
 const reply=await f.response.respondCentral(f.authorization,[{role:'user',text:'Mejor a las once y media de la mañana'}],new AbortController().signal,R,'Europe/Madrid',undefined,undefined,context);
 assert.equal(reply.proposal.summary.startsAt,'2026-12-02T10:30:00Z');assert.equal(reply.bookingContext.business.id,B);
 assert.equal(reply.bookingContext.requested.timeFrom,'11:30');assert.equal(f.ledger[0].p_operation,'invalidate');assert.equal(f.providers.length,1);
});

test('prepare cannot override exact time, and products are never bookable service choices',async()=>{
 const f=fixture(),tool=f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal,exactContext());
 await assert.rejects(()=>tool.run('prepare_booking',JSON.stringify({...exactContext().selection,starts_at:'2026-12-02T10:30:00Z'})),/no coincide/);
 f.setServices([{id:S,name:'Corte',active:true,duration_minutes:30,price:12,currency:'EUR'},{id:K,name:'Champú',active:true,duration_minutes:0,price:10,currency:'EUR',ui_metadata:{catalogKind:'product'}}]);
 const choices=await tool.run('read_services',JSON.stringify({business_id:B,query:''}));assert.equal(choices.services.length,1);assert.equal(choices.services[0].id,S);
 assert.equal(f.ledger.some(e=>e.p_operation==='prepare'),false);
});

test('automatically assigned professional is frozen into the same plan and command without asking the user',async()=>{
 const f=fixture();f.setSlots([{startsAt:'2026-12-02T09:00:00Z',endsAt:'2026-12-02T09:30:00Z',staffId:K}]);
 const tool=f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal,exactContext());
 const result=await tool.run('prepare_booking',JSON.stringify({...exactContext().selection,starts_at:'2026-12-02T09:00:00Z'}));
 assert.equal(result.proposal.summary.professional,'Rosa');assert.equal(f.ledger.find(e=>e.p_operation==='prepare').p_payload.command.staff_id,K);
});

test('canonical confirmed state is returned exactly and restaurant rejects a professional requirement',async()=>{
 const f=fixture();f.setCanonicalStatus('CONFIRMED');
 const tool=f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal,exactContext());
 const prepared=await tool.run('prepare_booking',JSON.stringify({...exactContext().selection,starts_at:'2026-12-02T09:00:00Z'}));
 assert.equal((await f.tools.confirmCentralBooking(f.authorization,prepared.proposal.id)).status,'CONFIRMED');
 f.setRestaurant();const restaurant=f.tools.centralBookingTools(f.authorization,S,[B],new AbortController().signal);
 await assert.rejects(()=>restaurant.run('read_availability',JSON.stringify({...exactContext().selection,party_size:2,staff_id:K})),/no profesional/);
});

test('one missing service question preserves exact time across turns; final confirmation uses the canonical write once',async()=>{
 const f=fixture();f.setServices([{id:S,name:'Corte',active:true,duration_minutes:30,price:12,currency:'EUR'},{id:K,name:'Color',active:true,duration_minutes:60,price:20,currency:'EUR'}]);
 const steps=[callReply('read_catalog',{query:'Peluquería María',activity:'peluqueria'}),callReply('read_services',{business_id:B,query:''}),{status:'completed',usage:{input_tokens:100,output_tokens:20},output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'¿Qué servicio necesitas: Corte o Color?'}]}]}];
 f.setReply((_body,count)=>steps[count-1]);const signal=new AbortController().signal;
 const first=await f.response.respondCentral(f.authorization,[{role:'user',text:'Resérvame mañana a las 10 en Peluquería María'}],signal,R,'Europe/Madrid');
 assert.equal(first.bookingContext.requested.date,'2026-12-02');assert.equal(first.bookingContext.services.length,2);assert.equal(first.proposal,undefined);assert.equal((first.answer.match(/¿/g)||[]).length,1);
 f.setReply(callReply('read_availability',{business_id:B,service_ids:[S],date:'2026-12-02',staff_id:null,party_size:null,time_from:null,time_to:null}));
 const second=await f.response.respondCentral(f.authorization,[{role:'user',text:'Resérvame mañana a las 10 en Peluquería María'},{role:'assistant',text:first.answer},{role:'user',text:'Corte'}],signal,S,'Europe/Madrid',undefined,undefined,first.bookingContext);
 assert.equal(second.proposal.summary.startsAt,'2026-12-02T09:00:00Z');assert.equal(second.proposal.summary.total,12);assert.match(second.answer,/¿Confirmas esta reserva/);
 await f.tools.confirmCentralBooking(f.authorization,second.proposal.id);await f.tools.confirmCentralBooking(f.authorization,second.proposal.id);
 assert.equal(f.calls.filter(c=>c.url.endsWith('/bookings/catalog')).length,1);assert.equal(f.providers.length,4,'3 initial synthetic tool turns and 1 follow-up; no inference for confirmation');
});

test('later and ordinal alternatives cannot be forced back to the original exact time',async()=>{
 const f=fixture(),context=exactContext();f.setReply(callReply('read_availability',context.selection));
 const later=await f.response.respondCentral(f.authorization,[{role:'user',text:'Mejor más tarde'}],new AbortController().signal,R,'Europe/Madrid',undefined,undefined,context);
 assert.equal(later.bookingContext.requested.timeFrom,'10:01');assert.equal(later.bookingContext.requested.timeTo,null);
 context.alternatives=[{startsAt:'2026-12-02T10:30:00Z',endsAt:'2026-12-02T11:00:00Z',staffId:null}];
 const chosen=await f.response.respondCentral(f.authorization,[{role:'user',text:'la primera'}],new AbortController().signal,S,'Europe/Madrid',undefined,undefined,context);
 assert.equal(chosen.proposal.summary.startsAt,'2026-12-02T10:30:00Z');assert.equal(chosen.bookingContext.requested.timeFrom,'11:30');
});

test('revoked business authorization is checked again immediately before the canonical write',async()=>{
 const f=fixture(),tool=f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal,exactContext());
 const prepared=await tool.run('prepare_booking',JSON.stringify({...exactContext().selection,starts_at:'2026-12-02T09:00:00Z'}));
 f.setBusinessAllowed(false);await assert.rejects(()=>f.tools.confirmCentralBooking(f.authorization,prepared.proposal.id),/ya no está autorizado/);
 assert.equal(f.calls.some(c=>c.url.endsWith('/bookings/catalog')),false);
});

test('required catalogue options stay in the conversation and selected associations reach the existing quote and command',async()=>{
 const f=fixture();f.setQuoteHandler(body=>({ready:body.selectedIds.includes(R),serviceIds:[S],lines:[{name:'Corte'}],totalPrice:15,currency:'EUR',missingRequired:body.selectedIds.includes(R)?[]:['Tratamiento'],options:[{associationId:R,name:'Tratamiento',price:3,currency:'EUR'}]}));
 const tool=f.tools.centralBookingTools(f.authorization,R,[B],new AbortController().signal,exactContext());
 const missing=await tool.run('read_availability',JSON.stringify(exactContext().selection));assert.equal(missing.requiresSelection,true);assert.equal(tool.context.options[0].id,R);assert.equal(f.calls.some(c=>c.url.includes('/booking-availability')),false);
 const prepared=await tool.run('prepare_booking',JSON.stringify({...exactContext().selection,selected_ids:[R],starts_at:'2026-12-02T09:00:00Z'}));
 assert.equal(prepared.proposal.summary.total,15);assert.equal(f.ledger.find(e=>e.p_operation==='prepare').p_payload.command.selected_ids[0],R);
});

test('GO Espacios workspace never prepares bookings even if the provider calls an unadvertised tool',async()=>{
 const f=fixture();f.setReply(callReply('prepare_booking',{...exactContext().selection,starts_at:'2026-12-02T09:00:00Z'}));
 await assert.rejects(()=>f.response.respondCentral(f.authorization,[{role:'user',text:'Lee mi espacio'}],new AbortController().signal,R,'Europe/Madrid',undefined,undefined,undefined,true),/contexto actual/);
 assert.equal(f.providers[0].tools.some(tool=>tool.name==='prepare_booking'),false);assert.equal(f.ledger.some(entry=>entry.p_operation==='prepare'),false);assert.equal(f.calls.length,0);
});
