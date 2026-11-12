import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ts=createRequire(import.meta.url)('typescript');
const compile=file=>ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
const nodes=value=>!value||typeof value!=='object'?[]:[value,...(value.children??[]).flatMap(nodes)];
const labels=value=>typeof value==='string'?value:(value?.children??[]).map(labels).join(' ');
const tick=()=>new Promise(setImmediate);
const support={exports:{}};vm.runInNewContext(compile('lib/supportRequests.ts'),support);

function fixture(gateway){let cursor=0,slots=[],effects=[];const confirmations=[];const calls=[],keyboardListeners={};
  let lifecycle;
  const equal=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
  const React={createElement:(type,props,...children)=>({type,props:props??{},children:children.flat(Infinity)}),
    useState(initial){const i=cursor++;slots[i]??={value:initial};return [slots[i].value,value=>{slots[i].value=typeof value==='function'?value(slots[i].value):value;}];},
    useRef(value){return React.useState({current:value})[0];},useCallback:fn=>fn,
    useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||!equal(old.deps,deps)){slots[i]={deps};effects.push(()=>{old?.cleanup?.();slots[i].cleanup=fn();});}}};
  const access={allowed:true,isOwner:true,userId:'synthetic-admin',checking:false},view={isAdminView:true};
  const scope={exports:{},setTimeout,require(name){if(name==='@/contexts/GoAdminAccessContext')return{useAdminAccess:()=>access};if(name==='@/contexts/GoViewContext')return{useGoView:()=>view};if(name==='./LandingSupport')return{LandingSupport:'LandingSupport'};if(name==='@/components/pilots/PilotLabPanel')return{PilotLabPanel:'PilotLabPanel'};if(name==='@/hooks/useSupportRefresh')return{useSupportRefresh:(enabled,refresh,invalidate)=>{lifecycle={enabled,refresh,invalidate};}};if(name==='react')return {...React,default:React};
    if(name==='react-native')return {Platform:{OS:'ios'},StyleSheet:{create:value=>value},Alert:{alert:(...args)=>confirmations.push(args),prompt:(...args)=>confirmations.push(args)},Linking:{openURL:async()=>{}},
      Keyboard:{addListener:(event,listener)=>{keyboardListeners[event]=listener;return {remove(){delete keyboardListeners[event];}};},isVisible:()=>false,dismiss:()=>calls.push('keyboard-dismiss')},
      Modal:'Modal',KeyboardAvoidingView:'KeyboardAvoidingView',ScrollView:'ScrollView',Text:'Text',TextInput:'TextInput',TouchableOpacity:'TouchableOpacity',View:'View'};
    if(name==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({top:47,bottom:34})};
    if(name==='@/components/ui/GoCloseButton')return {GoCloseButton:'GoCloseButton'};
    if(name==='@/components/ui/GoNavigationFloating')return {GoNavigationFloating:'GoNavigationFloating'};
    if(name==='@/lib/supportRequests')return {...support.exports,newSupportRequestKey:()=>`key-${calls.length+1}`};
    throw Error(name);}};
  vm.runInNewContext(compile('components/landing/SupportAdminPanel.tsx'),scope);
  const props={visible:true,onClose:()=>calls.push('close'),view:'received',gateway,handedness:'right'};
  return {props,calls,confirmations,access,view,foreground:()=>{if(lifecycle.enabled)lifecycle.refresh();},sessionChanged:()=>lifecycle.invalidate(),keyboardShow:()=>keyboardListeners.keyboardDidShow?.(),keyboardHide:()=>keyboardListeners.keyboardDidHide?.(),render(p=props){cursor=0;effects=[];const tree=scope.exports.SupportAdminPanel(p);for(const run of effects)run();return tree;}};
}

test('ADMIN actual panel loads the real queue, opens a thread and sends a revisioned response',async()=>{
  const row={id:'one',reference:'AY-00000001',kind:'incident',body:'Ejemplo',status:'received',revision:1,hasResponse:false,
    detail:'Ejemplo',createdAt:'2026-11-07T10:00:00Z',messages:[],attachments:[]};
  const seen=[];const gateway={listAdmin:async filter=>{seen.push(filter);return {items:[row],total:1};},
    detail:async id=>{assert.equal(id,'one');return row;},
    act:async(id,command)=>{assert.equal(id,'one');seen.push(command);return {...row,revision:2,messages:[{id:'m',body:command.body,createdAt:row.createdAt}]};}};
  const f=fixture(gateway);f.render();await tick();let tree=f.render();
  assert.equal(seen[0].status,'received');assert.ok(labels(tree).includes('AY-00000001'));
  nodes(tree).find(node=>node.props.accessibilityLabel==='Abrir AY-00000001').props.onPress();await tick();tree=f.render();
  nodes(tree).find(node=>node.props.accessibilityLabel==='Respuesta o nota interna').props.onChangeText('Respuesta real');tree=f.render();
  nodes(tree).find(node=>node.type==='TouchableOpacity'&&labels(node)==='ENVIAR').props.onPress();await tick();tree=f.render();
  assert.ok(seen.some(command=>command.action==='reply'&&command.body==='Respuesta real'&&command.revision===1));
  assert.ok(labels(tree).includes('Respuesta real'));
});

test('ADMIN refreshes foreground data and discards late detail after identity or view changes',async()=>{
  const row={id:'one',reference:'AY-1',kind:'help',detail:'Old account',status:'received',revision:1};
  let loads=0,resolveDetail;
  const f=fixture({listAdmin:async()=>{loads++;return{items:[row],total:1};},detail:()=>new Promise(resolve=>{resolveDetail=resolve;})});
  f.render();await tick();let tree=f.render();assert.equal(loads,1);
  f.foreground();await tick();tree=f.render();assert.equal(loads,2);
  nodes(tree).find(node=>node.props.accessibilityLabel==='Abrir AY-1').props.onPress();
  f.sessionChanged();tree=f.render();resolveDetail({...row,detail:'Private late response'});await tick();tree=f.render();
  assert.equal(labels(tree).includes('Private late response'),false);assert.equal(labels(tree).includes('AY-1'),false);
  f.render({...f.props,view:'help'});await tick();tree=f.render({...f.props,view:'help'});
  nodes(tree).find(node=>node.props.accessibilityLabel==='Abrir AY-1').props.onPress();
  f.render({...f.props,view:'improvement'});resolveDetail({...row,detail:'Wrong view'});await tick();
  assert.equal(labels(f.render({...f.props,view:'improvement'})).includes('Wrong view'),false);
});

test('ADMIN swipe requires confirmation and does not also open the card',async()=>{
  const row={id:'one',reference:'AY-00000001',kind:'help',detail:'Consulta',status:'received',revision:1,createdAt:'2026-11-07T10:00:00Z'};
  let opens=0;const f=fixture({listAdmin:async()=>({items:[row],total:1}),detail:async()=>{opens++;return row;}});
  f.render();await tick();const tree=f.render();
  const card=nodes(tree).find(node=>node.type==='View'&&node.props.onTouchStart);
  card.props.onTouchStart({nativeEvent:{pageX:20,pageY:100}});
  card.props.onTouchEnd({nativeEvent:{pageX:115,pageY:105}});
  nodes(card).find(node=>node.props.accessibilityLabel==='Abrir AY-00000001').props.onPress();
  assert.equal(opens,0);assert.equal(f.confirmations.length,1);
  assert.ok(f.confirmations[0][0].includes('solucionada'));
});
test('ADMIN visual support does not claim reception or call the backend before activation',async()=>{
  let requests=0;const f=fixture({listAdmin:async()=>{requests++;return {items:[],total:0};}});
  const tree=f.render({...f.props,backendReady:false});await tick();
  assert.equal(requests,0);
  assert.ok(labels(tree).includes('pendiente de conexión al servidor'));
  assert.ok(nodes(tree).some(node=>node.props.accessibilityLabel==='Volver a AYUDA'));
  assert.equal(labels(tree).includes('No hay solicitudes'),false);
});
test('ADMIN uses one persistent bottom floating control: X closes, detail arrow returns, keyboard arrow only dismisses',async()=>{
  const row={id:'one',reference:'AY-1',kind:'help',detail:'Consulta',status:'received',revision:1};
  const f=fixture({listAdmin:async()=>({items:[row],total:1}),detail:async()=>row});
  f.render();await tick();let tree=f.render();
  const nav=()=>nodes(tree).find(node=>node.type==='GoNavigationFloating');
  const control=()=>nodes(nav()).find(node=>node.type==='GoCloseButton');
  assert.equal(nav().props.screenKey,'support-admin');assert.equal(nav().props.initialBottom,0);
  assert.equal(nav().props.keyboardResponsive,true);assert.equal(control().props.level,'container');
  assert.equal(nodes(tree).filter(node=>node.type==='GoCloseButton').length,1);
  assert.equal(nodes(tree).find(node=>node.type==='View'&&node.props.style?.minHeight===66)?.children.some(child=>child.type==='GoCloseButton'),false);
  f.keyboardShow();tree=f.render();assert.equal(control().props.keyboardVisible,true);control().props.onPress();assert.deepEqual(f.calls,['keyboard-dismiss']);
  f.keyboardHide();tree=f.render();nodes(tree).find(node=>node.props.accessibilityLabel==='Abrir AY-1').props.onPress();await tick();tree=f.render();
  assert.equal(control().props.level,'panel');control().props.onPress();tree=f.render();assert.equal(control().props.level,'container');
  control().props.onPress();assert.deepEqual(f.calls,['keyboard-dismiss','close']);
});

test('Pilotos opens a native laboratory even while support reception is disabled',()=>{
 const f=fixture({});let tree=f.render({...f.props,backendReady:false});
 const entry=nodes(tree).find(n=>n.props.accessibilityLabel==='Abrir Pilotos Laboratorio');assert.ok(entry);entry.props.onPress();
 tree=f.render({...f.props,backendReady:false});assert.equal(tree.type,'PilotLabPanel');assert.equal(tree.props.backendReady,false);assert.equal(tree.props.gateway,f.props.gateway);
 tree.props.onClose();tree=f.render({...f.props,backendReady:false});assert.ok(nodes(tree).some(n=>n.props.accessibilityLabel==='Abrir Pilotos Laboratorio'));
});

test('V2 reuses the ADMIN queue and composer, displays both parties and separates each recipient',async()=>{
 const a={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',name:'Empresa de prueba A'},b={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',name:'Empresa de prueba B'};
 const row={id:'ticket-a',reference:'AY-A',kind:'help',status:'received',revision:1,senderId:'same-admin',senderName:'Cliente de prueba',recipientBusinessId:a.id,recipientBusinessName:a.name,detail:'Consulta privada A',messages:[]};
 const filters=[],actions=[];const f=fixture({enterpriseBusinesses:async()=>[a,b],
  listAdmin:async filter=>{filters.push(filter);return{items:filter.recipientBusinessId===a.id?[row]:[],total:filter.recipientBusinessId===a.id?1:0};},detail:async()=>row,
  act:async(id,command)=>{actions.push({id,command});return{...row,revision:2,messages:[{id:'reply',authorId:row.senderId,senderSide:'recipient',body:command.body,createdAt:'2026-11-11T00:00:00Z'}]};}});
 f.render();await tick();let tree=f.render();
 nodes(tree).find(n=>n.props.accessibilityLabel==='Soporte a clientes de '+a.name).props.onPress();f.render();await tick();tree=f.render();
 assert.equal(filters.at(-1).recipientBusinessId,a.id);assert.match(labels(tree).replace(/\s+/g,' '),/De: Cliente de prueba · Para: Empresa de prueba A/);
 nodes(tree).find(n=>n.props.accessibilityLabel==='Abrir AY-A').props.onPress();await tick();tree=f.render();
 assert.match(labels(tree),/Responder desde Empresa de prueba A a Cliente de prueba/);
 nodes(tree).find(n=>n.props.accessibilityLabel==='Respuesta o nota interna').props.onChangeText('Respuesta para A');tree=f.render();
 nodes(tree).find(n=>n.type==='TouchableOpacity'&&labels(n)==='ENVIAR').props.onPress();await tick();tree=f.render();
 assert.equal(actions[0].id,row.id);assert.equal(actions[0].command.revision,1);
 assert.match(labels(tree),/De: Empresa de prueba A · Para: Cliente de prueba/,'same ADMIN sender ID must not reverse the response direction');
 nodes(tree).find(n=>n.props.accessibilityLabel==='Soporte a clientes de '+b.name).props.onPress();tree=f.render();
 assert.equal(labels(tree).includes('Consulta privada A'),false);await tick();tree=f.render();assert.equal(filters.at(-1).recipientBusinessId,b.id);
 nodes(tree).find(n=>n.props.accessibilityLabel==='Nueva consulta de prueba a '+b.name).props.onPress();tree=f.render();
 assert.equal(tree.type,'LandingSupport');assert.equal(tree.props.recipientBusinessId,b.id);tree.props.onClose();tree=f.render();
 nodes(tree).find(n=>n.props.accessibilityLabel==='Escribir a GO').props.onPress();tree=f.render();assert.equal(tree.type,'LandingSupport');assert.equal(tree.props.recipientBusinessId,null);
});

test('V2 has no reception without an active service and keeps the same GO help composer available',async()=>{
 let requests=0;const f=fixture({enterpriseBusinesses:async()=>[],listAdmin:async()=>{requests++;return{items:[],total:0};}});
 f.render();await tick();let tree=f.render();assert.match(labels(tree),/Sin servicio empresarial activo/);
 assert.equal(nodes(tree).some(n=>n.props.accessibilityLabel?.startsWith('Nueva consulta de prueba')),false);
 nodes(tree).find(n=>n.props.accessibilityLabel==='Escribir a GO').props.onPress();tree=f.render();assert.equal(tree.type,'LandingSupport');assert.equal(tree.props.recipientBusinessId,null);
 const pending=fixture({enterpriseBusinesses:async()=>{throw Error('must not call');}});tree=pending.render({...pending.props,backendReady:false});
 nodes(tree).find(n=>n.props.accessibilityLabel==='Escribir a GO').props.onPress();tree=pending.render({...pending.props,backendReady:false});
 assert.equal(tree.type,'LandingSupport');assert.equal(tree.props.gateway,undefined);assert.equal(requests,1);
});

test('direct panel rendering denies EMPRESA, PARTICULAR, technical ADMIN, expired and rechecking sessions; revocation erases late data',async()=>{
 for(const profile of [{allowed:false,isOwner:false},{allowed:true,isOwner:false},{userId:null},{checking:true}]){
  let calls=0;const f=fixture({listAdmin:async()=>{calls++;return{items:[],total:0};},enterpriseBusinesses:async()=>{calls++;return[];}});Object.assign(f.access,profile);
  assert.equal(f.render(),null);await tick();assert.equal(calls,0);
 }
 const context=fixture({});context.view.isAdminView=false;assert.equal(context.render(),null);
 let resolve;const f=fixture({enterpriseBusinesses:()=>new Promise(r=>{resolve=r;}),listAdmin:async()=>({items:[],total:0})});f.render();
 f.access.isOwner=false;assert.equal(f.render(),null);resolve([{id:'private',name:'Late private business'}]);await tick();assert.equal(f.render(),null);
 f.access.isOwner=true;f.render();await tick();assert.equal(labels(f.render()).includes('Late private business'),false);
});

test('failed authorization refresh removes the cached conversation and stale destination responses are discarded',async()=>{
 const a={id:'a',name:'Prueba A'},b={id:'b',name:'Prueba B'},row={id:'r',reference:'AY-PRIVATE',kind:'help',status:'received',revision:1,detail:'Private A',recipientBusinessId:'a'};
 let denied=false,resolve;const f=fixture({enterpriseBusinesses:async()=>[a,b],listAdmin:async filter=>{if(denied)throw Error('403');return{items:filter.recipientBusinessId==='a'?[row]:[],total:1};},detail:()=>new Promise(r=>{resolve=r;})});
 f.render();await tick();let tree=f.render();nodes(tree).find(n=>n.props.accessibilityLabel==='Soporte a clientes de Prueba A').props.onPress();f.render();await tick();tree=f.render();
 nodes(tree).find(n=>n.props.accessibilityLabel==='Abrir AY-PRIVATE').props.onPress();tree=f.render();
 nodes(tree).find(n=>n.props.accessibilityLabel==='Soporte a clientes de Prueba B').props.onPress();f.render();resolve({...row,detail:'Late private A'});await tick();tree=f.render();assert.equal(labels(tree).includes('Late private A'),false);
 nodes(tree).find(n=>n.props.accessibilityLabel==='Soporte a clientes de Prueba A').props.onPress();f.render();await tick();tree=f.render();assert.ok(labels(tree).includes('Private A'));
 denied=true;f.foreground();await tick();tree=f.render();assert.equal(labels(tree).includes('Private A'),false);
});

test('V2 mobile gateway binds requests, filters, receipts and message direction to the server destination',async()=>{
 const owner='11111111-1111-4111-8111-111111111111',recipient='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 const raw={id:'ticket',reference:'AY-TEST',request_key:'key',kind:'help',body:'Consulta',status:'received',sender_id:owner,business_id:null,recipient_business_id:recipient,recipient_business_name:'Prueba A',revision:1,
  messages:[{id:'m',author_id:owner,body:'Respuesta A',internal:false,created_at:'2026-11-11T00:00:00Z',sender_side:'recipient'}]};
 let current=true,wrong=false;const calls=[],scope={exports:{},URLSearchParams,require(name){
  if(name==='expo-file-system/legacy')return{};
  if(name==='@/lib/authSession')return{captureAuthIdentity:async()=>({userId:owner}),isAuthIdentityCurrent:async()=>current};
  if(name==='./booking')return{supabaseApiRequest:async(path,init={},required,expected)=>{calls.push({path,init});assert.equal(required,true);assert.equal(expected,owner);
   if(path.endsWith('/enterprise/businesses'))return{items:[{id:recipient,name:'Prueba A'}]};
   const row={...raw,recipient_business_id:wrong?null:recipient};return path.includes('/requests?')?{items:[row],total:1}:row;}};
  throw Error(name);
 }};
 vm.runInNewContext(compile('data/supportGateway.ts'),scope);const gateway=scope.exports.supportGateway;
 assert.equal((await gateway.enterpriseBusinesses())[0].id,recipient);
 const receipt=await gateway.create({kind:'help',message:'Consulta',requestKey:'key',recipientBusinessId:recipient});
 assert.equal(JSON.parse(calls.at(-1).init.body).recipientBusinessId,recipient);assert.equal(receipt.recipientBusinessId,recipient);
 assert.equal(receipt.messages[0].senderSide,'recipient');assert.match(support.exports.supportMessageRoute(receipt,receipt.messages[0]),/^De: Prueba A/);
 assert.equal((await gateway.listAdmin({recipientBusinessId:recipient})).items[0].id,'ticket');
 assert.equal(new URL('https://local.invalid'+calls.at(-1).path).searchParams.get('recipientBusinessId'),recipient);
 wrong=true;await assert.rejects(gateway.create({kind:'help',message:'Consulta',requestKey:'key',recipientBusinessId:recipient}),/confirmó/);
 await assert.rejects(gateway.listAdmin({recipientBusinessId:recipient}),/destinatario/);
 current=false;await assert.rejects(gateway.enterpriseBusinesses(),/sesión/);
});

test('V2 real API and isolated PostgreSQL enforce live OWNER, per-company conversations, private files and intact V1 help',async()=>{
 const serverRoot=fileURLToPath(new URL('../../api-server/',import.meta.url));
 const serverRequire=createRequire(path.join(serverRoot,'package.json'));
 const {PGlite}=serverRequire('@electric-sql/pglite'),{build}=serverRequire('esbuild'),express=serverRequire('express');
 const db=new PGlite(),tempParent=path.resolve('.'),dir=await mkdtemp(path.join(tempParent,'.support-v2-test-'));
 const owner='11111111-1111-4111-8111-111111111111',company='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333',person='44444444-4444-4444-8444-444444444444',technical='55555555-5555-4555-8555-555555555555';
 const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',inactive='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
 let sequence=0;const key=()=>`99999999-9999-4999-8999-${String(++sequence).padStart(12,'0')}`;
 const query=(sql,args=[])=>db.query(sql,args),superuser=()=>db.exec('reset role;');
 const user=async id=>{await db.exec('reset role;set role authenticated;');await query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
 const rpc=async(name,body)=>{assert.match(name,/^go_support_[a-z_]+$/);const entries=Object.entries(body);entries.forEach(([name])=>assert.match(name,/^p_[a-z_]+$/));
  return (await query(`select public.${name}(${entries.map(([name],i)=>`${name} => $${i+1}`).join(',')}) result`,entries.map(([,v])=>v))).rows[0].result;};
 const originalFetch=globalThis.fetch,oldUrl=process.env.SUPABASE_URL,oldKey=process.env.SUPABASE_PUBLISHABLE_KEY;
 const calls=[];let http;
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
   create table public.profiles(id uuid primary key,full_name text);
   create table public.businesses(id uuid primary key,owner_id uuid not null,verified boolean not null,name text);
   create table public.admin_memberships(user_id uuid primary key,level text,active boolean,permissions text[]);
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,unique(bucket_id,name));
   alter table storage.objects enable row level security;grant usage on schema storage to authenticated,anon;grant select,insert,delete on storage.objects to authenticated;`);
  await query('insert into auth.users values($1),($2),($3),($4),($5)',[owner,company,other,person,technical]);
  await query("insert into public.profiles values($1,'ADMIN de prueba'),($2,'Empresa A'),($3,'Empresa B'),($4,'Particular'),($5,'Técnico')",[owner,company,other,person,technical]);
  await query("insert into public.businesses values($1,$4,true,'Prueba A'),($2,$5,true,'Prueba B'),($3,$4,true,'Sin servicio')",[a,b,inactive,company,other]);
  await query("insert into public.admin_memberships values($1,'owner',true,'{}'),($2,'technical',true,'{admin.access}')",[owner,technical]);
  await db.exec(readFileSync(path.join(serverRoot,'supabase/drafts/go_support_v1.sql'),'utf8'));
  await db.exec(readFileSync(path.join(serverRoot,'supabase/drafts/go_support_v2_admin.sql'),'utf8'));
  await build({entryPoints:[path.join(serverRoot,'src/routes/support.ts')],outfile:path.join(dir,'router.mjs'),bundle:true,platform:'node',format:'esm',logLevel:'silent',
   banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
  const {default:router}=await import(pathToFileURL(path.join(dir,'router.mjs')));
  const app=express();app.use(express.json());app.use('/support',router);http=app.listen(0,'127.0.0.1');await new Promise(done=>http.once('listening',done));
  process.env.SUPABASE_URL='https://local-support-v2.invalid';process.env.SUPABASE_PUBLISHABLE_KEY='synthetic-public-key';
  globalThis.fetch=async(url,init={})=>{
   const target=new URL(url);if(target.origin!=='https://local-support-v2.invalid')return originalFetch(url,init);
   const id=String(init.headers?.Authorization??'').replace('Bearer ','');
   if(target.pathname==='/auth/v1/user')return [owner,company,other,person,technical].includes(id)?Response.json({id}):Response.json({}, {status:401});
   if(target.pathname==='/rest/v1/admin_memberships'){
    await superuser();const rows=(await query('select * from public.admin_memberships where user_id=$1',[id])).rows;return Response.json(rows);
   }
   if(target.pathname.startsWith('/rest/v1/rpc/')){
    const name=target.pathname.split('/').at(-1),body=JSON.parse(init.body);calls.push({id,name,body});await user(id);
    try{return Response.json(await rpc(name,body));}catch(error){return Response.json({code:error.code,message:error.message},{status:error.code==='42501'?403:error.code==='PT409'?409:400});}
   }
   throw Error('Unexpected external request '+target.pathname);
  };
  const base=`http://127.0.0.1:${http.address().port}/support`;
  const request=(route,id=owner,method='GET',body)=>originalFetch(base+route,{method,headers:{...(id?{Authorization:'Bearer '+id}:{}),'Content-Type':'application/json','x-go-context':'ADMIN'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const json=async(route,id=owner,method='GET',body)=>{const response=await request(route,id,method,body);assert.equal(response.status,200,await response.clone().text());return response.json();};
  const create=(id,businessId=null,recipientBusinessId=null,requestKey=key())=>json('/requests',id,'POST',{kind:'help',body:'Consulta sintética',requestKey,businessId,...(recipientBusinessId?{recipientBusinessId}:{}),senderId:person});
  const list=id=>'/requests?admin=true&recipientBusinessId='+id;
  assert.equal((await request('/enterprise/businesses',null)).status,401);
  assert.equal((await request('/enterprise/businesses','expired')).status,401);
  assert.deepEqual((await json('/enterprise/businesses')).items,[]);
  assert.equal((await request('/requests',owner,'POST',{kind:'help',body:'inactiva',requestKey:key(),recipientBusinessId:inactive})).status,403);
  const personal=await create(person),business=await create(company,a),businessB=await create(other,b);
  assert.equal(personal.recipient_business_id,null);assert.equal(business.recipient_business_id,null);
  assert.equal(business.sender_id,company,'client-supplied sender cannot impersonate another user');
  assert.equal((await json('/requests?admin=true')).total,3);
  await superuser();await query('insert into go_support_private.business_services values($1,true),($2,true),($3,false)',[a,b,inactive]);
  assert.equal((await json('/enterprise/businesses')).items.length,2);
  for(const id of [company,other,person,technical]){
   const before=calls.length;
   assert.equal((await request('/enterprise/businesses',id)).status,403);
   assert.equal((await request(list(a),id)).status,403);
   assert.equal((await request('/requests',id,'POST',{kind:'help',body:'forged',requestKey:key(),recipientBusinessId:a,role:'owner'})).status,403);
   assert.equal(calls.length,before,'middleware must reject before any V2 RPC');
  }
  const requestKey=key(),ticketA=await create(owner,null,a,requestKey),ticketB=await create(owner,null,b);
  assert.equal((await create(owner,null,a,requestKey)).id,ticketA.id);
  assert.equal((await request('/requests',owner,'POST',{kind:'help',body:'Consulta sintética',requestKey,recipientBusinessId:b})).status,409);
  assert.equal((await json(list(a))).items[0].id,ticketA.id);assert.equal((await json(list(b))).items[0].id,ticketB.id);
  assert.equal((await json('/requests?admin=true')).total,3,'GO queue excludes enterprise tickets');
  const answered=await json(`/requests/${ticketA.id}/actions`,owner,'POST',{key:key(),action:'reply',body:'Respuesta A',revision:1});
  assert.equal(answered.messages[0].sender_side,'recipient');assert.equal(answered.recipient_business_id,a);
  assert.equal((await json(list(a))).items[0].has_response,true);
  assert.equal((await json(`/requests/${ticketB.id}`)).messages.length,0);
  assert.equal((await request(`/requests/${ticketA.id}/actions`,owner,'POST',{key:key(),action:'reply',body:'Revisión caducada',revision:1})).status,409);
  const reserved=await json(`/requests/${ticketA.id}/files`,owner,'POST',{clientId:'testfile',name:'prueba.pdf',mime:'application/pdf',size:5});
  const fileInfo=await json(`/requests/${ticketA.id}`);assert.equal(fileInfo.files.length,0);
  await user(owner);const file=await rpc('go_support_file',{p_id:reserved.id,p_mode:'upload'});
  await query("insert into storage.objects(bucket_id,name,metadata) values('go-support-private',$1,$2)",[file.object_path,{size:5,mimetype:'application/pdf'}]);
  await json(`/files/${reserved.id}/confirm`,owner,'POST');
  for(const id of [company,other,person,technical]){
   for(const route of [`/requests/${ticketA.id}`,`/files/${reserved.id}/link`,`/files/${reserved.id}/content`])assert.equal((await request(route,id)).status,403);
   assert.equal((await request(`/requests/${ticketA.id}/actions`,id,'POST',{key:key(),action:'reply',body:'No autorizado',revision:2})).status,403);
   assert.equal((await request(`/requests/${ticketA.id}/files`,id,'POST',{clientId:'forged',name:'x.pdf',mime:'application/pdf',size:5})).status,403);
   assert.equal((await request(`/files/${reserved.id}/confirm`,id,'POST')).status,403);
   assert.equal((await request(`/files/${reserved.id}/content`,id,'POST',{forged:true})).status,403);
   assert.equal((await request(`/files/${reserved.id}`,id,'DELETE')).status,403);
   await user(id);
   assert.equal((await query('select * from public.go_support_requests where id=$1',[ticketA.id])).rows.length,0);
   assert.equal((await query('select * from public.go_support_messages where request_id=$1',[ticketA.id])).rows.length,0);
   assert.equal((await query('select * from public.go_support_files where id=$1',[reserved.id])).rows.length,0);
   assert.equal((await query('select * from public.go_support_events where request_id=$1',[ticketA.id])).rows.length,0);
   assert.equal((await query('select * from storage.objects where name=$1',[file.object_path])).rows.length,0);
   await assert.rejects(rpc('go_support_detail',{p_id:ticketA.id}),e=>e.code==='42501');
   await assert.rejects(rpc('go_support_create_enterprise',{p_kind:'help',p_body:'bypass API',p_request_key:key(),p_business_id:null,p_recipient_business_id:a}),e=>e.code==='42501');
   await assert.rejects(rpc('go_support_list_enterprise',{p_admin:true,p_status:null,p_kind:null,p_archived:false,p_offset:0,p_limit:30,p_from:null,p_to:null,p_sender:null,p_scope:'all',p_business_id:null,p_recipient_business_id:a}),e=>e.code==='42501');
   await assert.rejects(query('select * from go_support_private.business_services'),e=>e.code==='42501');
  }
  assert.equal((await request(`/requests/${ticketA.id}`,'expired')).status,401);
  await superuser();await query('update go_support_private.business_services set active=false where business_id=$1',[a]);
  assert.equal((await request(`/requests/${ticketA.id}`)).status,403);assert.equal((await request(list(a))).status,403);
  await create(company,a);assert.equal((await json('/requests?scope=business&businessId='+a,company)).total,2);
  await superuser();await query('update go_support_private.business_services set active=true where business_id=$1',[a]);
  await query("update public.admin_memberships set level='technical',permissions='{admin.access}' where user_id=$1",[owner]);
  assert.equal((await request('/enterprise/businesses')).status,403);
  assert.equal((await request(`/requests/${ticketA.id}`)).status,403,'original V2 sender loses access after role change');
  await user(owner);assert.equal((await query('select * from public.go_support_requests where id=$1',[ticketA.id])).rows.length,0);
  await superuser();await query("update public.admin_memberships set level='owner',active=false where user_id=$1",[owner]);
  assert.equal((await request('/enterprise/businesses')).status,403);
  await superuser();await query('update public.admin_memberships set active=true where user_id=$1',[owner]);
  assert.equal((await json(`/requests/${ticketA.id}`)).messages[0].body,'Respuesta A');
  const v1Answered=await json(`/requests/${business.id}/actions`,owner,'POST',{key:key(),action:'reply',body:'Ayuda GO sin contratación',revision:1});
  assert.equal(v1Answered.recipient_business_id,null);assert.equal((await json(`/requests/${business.id}`,company)).messages[0].body,'Ayuda GO sin contratación');
  assert.equal((await request(`/requests/${business.id}`,other)).status,403);
 }finally{
  globalThis.fetch=originalFetch;
  if(oldUrl===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=oldUrl;
  if(oldKey===undefined)delete process.env.SUPABASE_PUBLISHABLE_KEY;else process.env.SUPABASE_PUBLISHABLE_KEY=oldKey;
  if(http)await new Promise(done=>http.close(done));await db.close();
  assert.equal(path.dirname(dir),tempParent);await rm(dir,{recursive:true,force:true});
 }
});
