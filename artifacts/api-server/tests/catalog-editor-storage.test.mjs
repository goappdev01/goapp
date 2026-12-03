import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {build} from 'esbuild';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import express from 'express';

// Entire database is ephemeral WASM PostgreSQL. No environment URL, credentials or production access.
test('universal editor transaction on canonical sources, isolated PostgreSQL',async t=>{
 const db=new PGlite(),owner=randomUUID(),other=randomUUID(),business=randomUUID(),service=randomUUID(),product=randomUUID(),document=randomUUID();
 const scope={kind:'business',businessId:business},ownerScope={kind:'owner-document',ownerUserId:owner,documentKey:document,businessId:`demo_business_${owner}_${document}`};
 const g=(scope,ids)=>({version:1,revision:0,scope,groups:[{id:'g',name:'Grupo',order:0,archived:false}],subgroups:[{id:'s',groupId:'g',name:'Subgrupo',order:0,archived:false}],memberships:ids.map((itemId,order)=>({id:'m'+order,itemId,subgroupId:'s',order,archived:false}))});
 const current=snapshot=>{const{acknowledgement,...rest}=snapshot;return rest;};
 const as=async user=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);await db.exec('set role authenticated');};
 const read=async s=>(await db.query('select public.go_catalog_editor_read($1::jsonb) result',[JSON.stringify(s)])).rows[0].result;
 const save=async(s,base,graph,changes=[],requestId=randomUUID())=>(await db.query('select public.go_catalog_editor_save($1::jsonb,$2,$3,$4,$5::jsonb,$6::jsonb) result',[JSON.stringify(s),base.graph?.revision??0,base.catalogToken,requestId,JSON.stringify(graph),JSON.stringify(changes)])).rows[0].result;
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema go_catalog_private;create schema go_booking_discounts_private;
    create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table public.admin_memberships(user_id uuid,active boolean,level text);
    create table public.businesses(id uuid primary key,owner_id uuid,verified boolean,ui_metadata jsonb,booking_enabled boolean default true);
    create table public.business_settings(business_id uuid primary key,payload jsonb,updated_at timestamptz default now());
    create table public.bookings(id uuid primary key,business_id uuid,starts_at timestamptz,ends_at timestamptz,staff_id uuid,party_size integer,catalog_snapshot jsonb,change_proposal jsonb);
    create table public.staff(id uuid primary key,business_id uuid,display_name text,active boolean default true);
    create table public.availability(id uuid primary key,business_id uuid,staff_id uuid,weekday smallint,start_time time,end_time time,active boolean default true);
    create table public.services(id uuid primary key,business_id uuid,name text,description text,price numeric,currency text,duration_minutes integer,active boolean,ui_metadata jsonb,created_at timestamptz default now(),updated_at timestamptz default now());
    grant usage on schema public,auth to authenticated;grant execute on function auth.uid() to authenticated;grant select on public.admin_memberships to authenticated;
    alter table public.services enable row level security;
    create policy services_owner_manage on public.services for all to authenticated using(exists(select 1 from public.businesses b where b.id=business_id and b.owner_id=auth.uid() and b.verified));
    create policy services_public_read on public.services for select using(active and exists(select 1 from public.businesses b where b.id=business_id and b.verified and b.booking_enabled));
    grant select on public.services,public.businesses to authenticated,anon;grant update on public.services to authenticated;
    create function go_booking_discounts_private.quote(uuid,uuid[],uuid[],timestamptz) returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create function go_booking_discounts_private.price(uuid,jsonb,timestamptz) returns jsonb language sql stable as $$ select $2 $$;
    create function go_booking_discounts_private.rate(uuid,uuid,timestamptz) returns integer language sql stable as $$ select 0 $$;
    create function go_catalog_private.create_booking(p_business uuid,p_roots uuid[],p_selected uuid[],p_start timestamptz,p_staff uuid,p_request text,p_expected_quote jsonb,p_expected_plan jsonb,p_expected_end timestamptz,p_notes text,p_customer uuid)
      returns jsonb language plpgsql as $$ declare q jsonb; begin q:=go_booking_discounts_private.quote(p_business,p_roots,p_selected,p_start);return q;end $$;
  `);
  await db.query('insert into auth.users values($1),($2)',[owner,other]);
  await db.query('insert into admin_memberships values($1,true,$2)',[owner,'owner']);
  await db.exec(await readFile(new URL('../supabase/migrations/20261201121733_go_owner_business_documents.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/drafts/catalog_structure_editor_v1.sql',import.meta.url),'utf8'));
  await db.query('insert into businesses(id,owner_id,verified,ui_metadata) values($1,$2,true,$3::jsonb)',[business,owner,JSON.stringify({sectorId:'belleza',subId:'unas'})]);
  await db.query('insert into business_settings(business_id,payload) values($1,$2::jsonb)',[business,JSON.stringify({businessId:business,services:[{name:'Servicio',catalogId:service,price:25,duration:60,capacity:2}],plantillaItems:[],completedSteps:[1,2],floorPlan:{preserve:'exact'}})]);
  await db.query("insert into services(id,business_id,name,price,currency,duration_minutes,active,ui_metadata) values($1,$2,'Servicio',25,'EUR',60,true,$3::jsonb),($4,$2,'Producto',12,'EUR',0,true,$5::jsonb)",[service,business,JSON.stringify({catalogKind:'service',timing:{mode:'simple',phases:[{id:'work',kind:'work',durationMinutes:60,resources:[]}]},customerCapacity:2}),product,JSON.stringify({catalogKind:'product',variant:'mini'})]);
  const legacyName='Corte Ñ',legacyId=ownerScope.businessId+'_service_'+Array.from(legacyName.normalize('NFKC').trim().toLowerCase()).map(c=>c.codePointAt(0).toString(16)).join('_');
  const payload={version:1,ownerUserId:owner,config:{businessId:ownerScope.businessId,businessName:'Aislado',sectorId:'belleza',subId:'unas',services:[{name:legacyName,price:20,duration:40,capacity:3}],catalogProducts:[],plantillaItems:[{id:'professional',staffServices:[[legacyName]]}],completedSteps:[1,2]},reservations:[],bookings:[],entries:[],plan:{id:ownerScope.businessId.replace('demo_business_','demo_plan_'),businessId:ownerScope.businessId,elements:[]}};
  await as(owner);await db.query('select public.go_owner_business_save($1,0,$2::jsonb)',[document,JSON.stringify(payload)]);
  await t.test('fresh reads do not write; visibility independent of hierarchy',async()=>{
    const snapshot=await read(scope);assert.equal(snapshot.graph,null);assert.equal(snapshot.items.length,2);assert.equal(snapshot.activity.activity,'unas');
    await db.exec('reset role');assert.equal((await db.query('select count(*) n from go_catalog_private.editor_structures')).rows[0].n,0);await as(owner);
  });
  let base=await read(scope),graph=g(scope,[service,product]),replayCommand;
  await t.test('item edit and shared group links commit together, durable exact retry',async()=>{
    graph.groups.push({id:'g2',name:'Segundo',order:1,archived:false});graph.subgroups.push({id:'s2',groupId:'g2',name:'Compartido',order:0,archived:false});graph.memberships.push({id:'shared',itemId:product,subgroupId:'s2',order:0,archived:false});
    const changed={...base.items.find(i=>i.id===product),name:'Producto corregido',price:14},request=randomUUID();
    replayCommand={base:structuredClone(base),graph:structuredClone(graph),changes:[changed],request};
    const first=await save(scope,base,graph,[changed],request),replay=await save(scope,base,graph,[changed],request);
    assert.deepEqual(replay,first);assert.equal(first.graph.revision,1);assert.equal(first.items.filter(i=>i.id===product).length,1);assert.equal(first.graph.memberships.filter(m=>m.itemId===product).length,2);
    await assert.rejects(save(scope,base,graph,[{...changed,price:15}],request),/CATALOG_REQUEST_REUSED/);
    base=first;graph=first.graph;
  });
  await t.test('stale device cannot overwrite newer catalogue or relationships',async()=>{
    const stale=structuredClone(base),next=await save(scope,base,{...graph,groups:graph.groups.map(r=>({...r,name:r.name+' nuevo'}))});
    await assert.rejects(save(scope,stale,graph),/CATALOG_STRUCTURE_STALE/);base=next;graph=next.graph;
    await db.exec('reset role');await db.query('update services set price=price+1 where id=$1',[product]);await as(owner);
    await assert.rejects(save(scope,base,graph),/CATALOG_ITEMS_STALE/);base=await read(scope);graph=base.graph;
    const replay=await save(scope,replayCommand.base,replayCommand.graph,replayCommand.changes,replayCommand.request);
    assert.equal(replay.acknowledgement.revision,1);assert.equal(replay.graph.revision,base.graph.revision);
    assert.deepEqual(replay.items,base.items,'replay never returns an old catalogue over a newer device revision');
  });
  await t.test('invalid graph rolls back canonical edits, no partial success',async()=>{
    const item={...base.items.find(i=>i.id===product),name:'MUST NOT COMMIT'};
    const invalid={...graph,memberships:[...graph.memberships,{id:'bad',itemId:randomUUID(),subgroupId:'s',order:5,archived:false}]};
    await assert.rejects(save(scope,base,invalid,[item]),/CATALOG_ITEM_OR_PARENT_MISSING/);
    assert.deepEqual(await read(scope),current(base));
  });
  await t.test('unknown references, unsupported commercial rules and foreign photos fail closed',async()=>{
    await assert.rejects(save(scope,base,{...graph,groups:graph.groups.map((r,i)=>i===0?{...r,restrictions:{staffIds:[other]}}:r)}),/CATALOG_RULE_REFERENCE_INVALID/);
    await assert.rejects(save(scope,base,{...graph,groups:graph.groups.map((r,i)=>i===0?{...r,restrictions:{maxQuantity:3}}:r)}),/CATALOG_RULE_REFERENCE_UNSUPPORTED/);
    await assert.rejects(save(scope,base,graph,[{...base.items[0],photos:['go-storage:owner/'+other+'/'+document+'/'+randomUUID()+'.jpg']}]),/CATALOG_PHOTO_SCOPE/);
  });
  await t.test('common wizard and canonical service change together; timing and capacity remain coherent',async()=>{
    const changed={...base.items.find(i=>i.id===service),name:'Servicio renombrado',duration:75,price:30};
    const first=await save(scope,base,graph,[changed]);await db.exec('reset role');
    const row=(await db.query('select payload from business_settings where business_id=$1',[business])).rows[0].payload;
    assert.equal(row.services[0].name,changed.name);assert.equal(row.services[0].catalogId,service);assert.equal(row.services[0].duration,75);assert.equal(row.services[0].capacity,2);assert.deepEqual(row.floorPlan,{preserve:'exact'});
    const canonical=(await db.query('select ui_metadata from services where id=$1',[service])).rows[0].ui_metadata;
    assert.equal(canonical.timing.phases[0].durationMinutes,75);assert.equal(canonical.customerCapacity,2);
    await as(owner);base=first;graph=first.graph;
  });
  await t.test('creation uses one stable identity, private default and rolls back on invalid types',async()=>{
    const created={id:randomUUID(),kind:'product',name:'Nuevo',description:'Revisado',price:4,currency:'EUR',duration:0,active:true,private:true,photos:[]};
    const next={...graph,memberships:[...graph.memberships,{id:'new-product-link',itemId:created.id,subgroupId:'s',order:8,archived:false}]};
    const first=await save(scope,base,next,[created]);assert.equal(first.items.filter(i=>i.id===created.id).length,1);
    await db.exec('reset role');assert.equal((await db.query('select ui_metadata from services where id=$1',[created.id])).rows[0].ui_metadata.visible,false);await as(owner);
    await db.query('update services set active=true where id=$1',[created.id]);assert.equal((await db.query('select active from services where id=$1',[created.id])).rows[0].active,false,'legacy writer cannot activate a private item');
    await as(other);assert.equal((await db.query('select id from services where id=$1',[created.id])).rows.length,0,'existing public policy excludes private item');await as(owner);
    const bad={...first.graph,groups:first.graph.groups.map((g,i)=>i===0?{...g,order:null}:g)};
    await assert.rejects(save(scope,first,bad),/CATALOG_GRAPH_RULES_OR_NODE_INVALID/);assert.deepEqual(await read(scope),current(first));base=first;graph=first.graph;
  });
  await t.test('private RPC and tables inaccessible; unauthorized, unauthenticated, revoked denied',async()=>{
    await assert.rejects(db.query('select * from go_catalog_private.editor_structures'),/permission denied/);
    await assert.rejects(db.query('select go_catalog_private.editor_items($1::jsonb)',[JSON.stringify(scope)]),/permission denied/);
    await as(other);await assert.rejects(read(scope),/CATALOG_SCOPE_DENIED/);await assert.rejects(save(scope,base,graph),/CATALOG_SCOPE_DENIED/);
    await as(null);await assert.rejects(read(scope),/CATALOG_AUTH_REQUIRED/);await as(owner);
  });
  await t.test('publication is explicit and reversible, never changes business visibility or item identity',async()=>{
    const item=base.items.find(i=>i.name==='Nuevo');assert.equal(item.private,true);assert.equal(item.active,false);
    const published=await save(scope,base,graph,[{...item,private:false,active:true}]);
    await as(other);assert.equal((await db.query('select id from services where id=$1',[item.id])).rows.length,1);await as(owner);
    const hidden=await save(scope,published,published.graph,[{...published.items.find(i=>i.id===item.id),private:true,active:false}]);
    await as(other);assert.equal((await db.query('select id from services where id=$1',[item.id])).rows.length,0);await as(owner);
    assert.equal(hidden.items.filter(i=>i.id===item.id).length,1);base=hidden;graph=hidden.graph;
  });
  await t.test('owner document edits pin legacy IDs, preserve plan, bookings, staff and unrelated config',async()=>{
    let b=await read(ownerScope);assert.equal(b.items[0].id,legacyId);const change={...b.items[0],name:'Nuevo nombre',price:22};
    const first=await save(ownerScope,b,g(ownerScope,[legacyId]),[change]);assert.equal(first.items[0].id,legacyId);
    await db.exec('reset role');let row=(await db.query('select payload from go_owner_business_documents where owner_id=$1 and document_key=$2',[owner,document])).rows[0].payload;
    assert.equal(row.config.services[0].catalogId,legacyId);assert.equal(row.config.services[0].capacity,3);assert.deepEqual(row.plan,payload.plan);assert.deepEqual(row.bookings,[]);assert.deepEqual(row.config.completedSteps,[1,2]);assert.deepEqual(row.config.plantillaItems[0].staffServices,[['Nuevo nombre']]);
    await as(owner);assert.deepEqual(await read(ownerScope),current(first));
    await db.exec('reset role');await db.query('update admin_memberships set active=false where user_id=$1',[owner]);await as(owner);
    await assert.rejects(read(ownerScope),/CATALOG_SCOPE_DENIED/);await db.exec('reset role');await db.query('update admin_memberships set active=true where user_id=$1',[owner]);await as(owner);
  });
  await t.test('real Express management routes reach the transaction, reject expired/foreign sessions and report schema absence',async()=>{
    const dir=await mkdtemp(path.join(process.cwd(),'.go-editor-http-')),original=globalThis.fetch,env={SUPABASE_URL:process.env.SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY:process.env.SUPABASE_PUBLISHABLE_KEY,GO_CATALOG_STRUCTURE_EDITOR_ENABLED:process.env.GO_CATALOG_STRUCTURE_EDITOR_ENABLED};
    let server,missing=false,rpcCalls=0;
    try{
      const serverRoot=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
      await build({absWorkingDir:serverRoot,entryPoints:[path.join(serverRoot,'src/routes/management.ts')],outfile:path.join(dir,'management.mjs'),bundle:true,format:'esm',platform:'node',tsconfigRaw:{compilerOptions:{}},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
      await build({absWorkingDir:serverRoot,entryPoints:[path.join(serverRoot,'src/routes/ownerCatalog.ts')],outfile:path.join(dir,'owner.mjs'),bundle:true,format:'esm',platform:'node',tsconfigRaw:{compilerOptions:{}},banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"}});
      process.env.SUPABASE_URL='https://editor-test.invalid';process.env.SUPABASE_PUBLISHABLE_KEY='isolated-key';
      globalThis.fetch=async(url,init={})=>{
        const u=new URL(url);if(u.hostname==='127.0.0.1')return original(url,init);
        assert.equal(u.hostname,'editor-test.invalid','Unexpected external request blocked');
        const actor=init.headers?.Authorization==='Bearer owner'?owner:init.headers?.Authorization==='Bearer other'?other:null;
        if(u.pathname==='/auth/v1/user')return actor?Response.json({id:actor}):Response.json({error:'Expired'},{status:401});
        if(u.pathname==='/rest/v1/businesses')return Response.json(actor===owner&&u.searchParams.get('id')==='eq.'+business?[{id:business,timezone:'UTC',verified:true}]:[]);
        if(u.pathname==='/rest/v1/go_owner_business_documents'){
          if(actor!==owner||u.searchParams.get('document_key')!=='eq.'+document||u.searchParams.get('owner_id')!=='eq.'+owner)return Response.json([]);
          return Response.json((await db.query('select payload from go_owner_business_documents where owner_id=$1 and document_key=$2',[owner,document])).rows);
        }
        if(u.pathname.startsWith('/rest/v1/rpc/go_catalog_editor_')){
          rpcCalls++;if(missing)return Response.json({code:'PGRST202'},{status:404});
          await as(actor);const args=JSON.parse(init.body);
          try{const sql=u.pathname.endsWith('_read')?'select public.go_catalog_editor_read($1::jsonb) result':'select public.go_catalog_editor_save($1::jsonb,$2,$3,$4,$5::jsonb,$6::jsonb) result';
            const values=u.pathname.endsWith('_read')?[JSON.stringify(args.p_scope)]:[JSON.stringify(args.p_scope),args.p_expected,args.p_token,args.p_request,JSON.stringify(args.p_graph),JSON.stringify(args.p_changes)];
            return Response.json((await db.query(sql,values)).rows[0].result);
          }catch(error){return Response.json({code:error.code,message:error.message},{status:error.code==='42501'?403:400});}
        }
        throw Error('Unexpected request '+u.pathname);
      };
      const {default:router}=await import(pathToFileURL(path.join(dir,'management.mjs')));
      const app=express();app.use(express.json({limit:'2mb'}));app.use(router);
      const {registerOwnerCatalog}=await import(pathToFileURL(path.join(dir,'owner.mjs')));
      registerOwnerCatalog(app,(req,res,next)=>{if(req.header('authorization')!=='Bearer owner'){res.status(403).json({error:'Owner required'});return;}res.locals.adminUserId=owner;next();});
      server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
      const url=`http://127.0.0.1:${server.address().port}/businesses/${business}/catalog-editor`;
      const http=(suffix='',body,token='owner')=>original(url+suffix,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
      delete process.env.GO_CATALOG_STRUCTURE_EDITOR_ENABLED;
      for(const [suffix,body]of [['',undefined],['/save',{}],['/organize',{consent:true}]]){
        const inactive=await http(suffix,body);assert.equal(inactive.status,503);assert.equal((await inactive.json()).code,'CATALOG_EDITOR_NOT_ACTIVE');
      }
      assert.equal(rpcCalls,0,'off by default: no new SQL and no paid AI calls');
      assert.equal((await http('',undefined,'expired')).status,401);assert.equal((await http('',undefined,'other')).status,404);
      process.env.GO_CATALOG_STRUCTURE_EDITOR_ENABLED='true';
      assert.equal((await http()).status,200);assert.equal((await http('',undefined,'expired')).status,401);assert.equal((await http('',undefined,'other')).status,404);
      const current=await(await http()).json(),command={expectedRevision:current.graph.revision,catalogToken:current.catalogToken,requestId:randomUUID(),graph:current.graph,changes:[]};
      const saved=await http('/save',command);assert.equal(saved.status,200);const result=await saved.json();assert.equal(result.graph.revision,current.graph.revision+1);
      assert.deepEqual(await(await http('/save',command)).json(),result,'durable HTTP replay');
      const stale={...command,requestId:randomUUID()};assert.equal((await http('/save',stale)).status,409);
      assert.equal((await http('/save',{...command,extra:'forbidden'})).status,400);
      assert.equal((await http('/organize',{consent:true,requestId:randomUUID(),catalogToken:result.catalogToken,ids:['foreign-item']})).status,409);
      const ownerUrl=`http://127.0.0.1:${server.address().port}/business-documents/${document}/catalog-editor`;
      const ownerHttp=(suffix='',body)=>original(ownerUrl+suffix,{method:body?'POST':'GET',headers:{authorization:'Bearer owner','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
      const ownerRead=await ownerHttp();assert.equal(ownerRead.status,200);const ownerSnapshot=await ownerRead.json();
      const ownerSave=await ownerHttp('/save',{expectedRevision:ownerSnapshot.graph.revision,catalogToken:ownerSnapshot.catalogToken,requestId:randomUUID(),graph:ownerSnapshot.graph,changes:[]});
      assert.equal(ownerSave.status,200);assert.equal((await ownerSave.json()).graph.revision,ownerSnapshot.graph.revision+1);
      // Real SQL + JS comparison: Unicode lowercasing must never silently invent a legacy ID.
      await db.exec('reset role');const greek='ΟΣ';const jsLegacy=ownerScope.businessId+'_service_'+Array.from(greek.normalize('NFKC').trim().toLowerCase()).map(c=>c.codePointAt(0).toString(16)).join('_');
      const sqlLegacy=(await db.query('select go_catalog_private.editor_legacy_id($1,$2) id',[ownerScope.businessId,greek])).rows[0].id;
      if(sqlLegacy!==jsLegacy){
        const doc=(await db.query('select revision,payload from go_owner_business_documents where owner_id=$1 and document_key=$2',[owner,document])).rows[0];
        doc.payload.config.services.push({name:greek,duration:20,price:8,capacity:1});await as(owner);await db.query('select go_owner_business_save($1,$2,$3::jsonb)',[document,doc.revision,JSON.stringify(doc.payload)]);
        const unsafe=await ownerHttp();assert.equal(unsafe.status,409);assert.equal((await unsafe.json()).code,'CATALOG_LEGACY_ID_UNVERIFIED');
      }
      assert.ok(rpcCalls>=5);missing=true;const unavailable=await http();assert.equal(unavailable.status,503);assert.equal((await unavailable.json()).code,'CATALOG_EDITOR_DEPENDENCY');
    }finally{if(server)await new Promise(r=>server.close(r));globalThis.fetch=original;for(const [key,value]of Object.entries(env)){if(value===undefined)delete process.env[key];else process.env[key]=value;}await rm(dir,{recursive:true,force:true});}
  });
 }finally{await db.close();}
});
