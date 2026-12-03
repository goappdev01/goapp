import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function compiled(entry) {
  const dir = await mkdtemp(path.join(tmpdir(), 'go-catalog-import-'));
  const outfile = path.join(dir, 'module.mjs');
  await build({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'esm',
    banner: { js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);" } });
  return { module: await import(pathToFileURL(outfile)), dispose: () => rm(dir, { recursive: true, force: true }) };
}

test('public catalog extraction requires real named price rows and preserves missing duration', async () => {
  const { module: source, dispose } = await compiled('src/lib/catalogImport.ts');
  try {
    const html = `<html><body><ul><li>Corte señora · 25,50 € · 45 min</li>
      <li>Peinado · 12 EUR</li><li>Sin precio ni duración</li>
      <li>Corte señora · 25,50 € · 45 min</li></ul>
      <script><li>Servicio falso 999 €</li></script></body></html>`;
    assert.deepEqual(source.extractCatalogHtml(html), [
      { name: 'Corte señora', price: 25.5, duration: 45, description: '' },
      { name: 'Peinado', price: 12, duration: null, description: '' },
    ]);
    assert.deepEqual(source.extractCatalogHtml('<tr><td>Corte y peinado</td><td>8 €</td><td>36 €</td><td>10 min – 1 h</td></tr>'), []);
    assert.deepEqual(source.extractCatalogHtml('<tr><td>Retoque de raíz</td><td>32 €</td><td>1 h 10</td></tr>'),
      [{ name: 'Retoque de raíz', price: 32, duration: 70, description: '' }]);
    assert.deepEqual(source.extractCatalogHtml('<p>Ensaladilla · 12,90 € · Alérgenos: 3, 4.</p>'),
      [{ name: 'Ensaladilla', price: 12.9, duration: null, description: 'Alérgenos 3, 4.' }]);
    assert.equal(source.extractCatalogHtml(Array.from({length:45},(_,i)=>`<li>Plato ${i+1} · 8 €</li>`).join('')).length,41);
    for (const url of ['http://example.com', 'https://127.0.0.1/menu',
      'https://user:pass@example.com/menu', 'https://example.local/menu',
      'https://example.com:8443/menu']) {
      assert.throws(() => source.catalogUrl(url));
    }
    for (const address of ['127.0.0.1','10.4.5.6','169.254.169.254','192.168.0.2',
      '192.0.0.9','198.19.1.1','::1','fe80::1','2001:db8::1','::ffff:127.0.0.1'])
      assert.equal(source.publicCatalogAddress(address), false, address);
    assert.equal(source.publicCatalogAddress('8.8.8.8'), true);
    assert.equal(source.publicCatalogAddress('2001:4860:4860::8888'), true);
    assert.deepEqual(source.extractCatalogText('TAPAS\nCroquetas 8,50 €\nTortilla 6,00 €\nPeluquería\nCorte 25,50 € · 30 min'), [
      { name: 'Croquetas', price: 8.5, duration: null, description: '', category: 'TAPAS', needsReview: true },
      { name: 'Tortilla', price: 6, duration: null, description: '', category: 'TAPAS', needsReview: true },
      { name: 'Corte', price: 25.5, duration: 30, description: '', category: 'Peluquería', needsReview: false },
    ]);
    assert.deepEqual(source.extractCatalogText('Tinte desde 20 €\nPlato del día 8 € 12 €'), []);
    assert.deepEqual(source.extractCatalogText('BEBIDAS\nRefresco (Grande) 3,50 €')[0],
      { name: 'Refresco', variant: 'Grande', category: 'BEBIDAS', price: 3.5, duration: null, description: '', needsReview: true });
  } finally { await dispose(); }
});

test('catalog import checks owner, validates review and only confirms via authenticated RPC', async () => {
  const { module: { default: router }, dispose } = await compiled('src/routes/management.ts');
  const { default: express } = await import('express');
  const app = express(); app.use(express.json()); app.use(router);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const oldFetch = globalThis.fetch, oldUrl = process.env.SUPABASE_URL, oldKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const business = '11111111-1111-4111-8111-111111111111';
  const owner = '22222222-2222-4222-8222-222222222222';
  let owns = true, rpc = [], providerCalls = [];
  process.env.SUPABASE_URL = 'https://supabase.invalid'; process.env.SUPABASE_PUBLISHABLE_KEY = 'public';
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.pathname === '/auth/v1/user') return Response.json({ id: owner });
    if (u.pathname === '/rest/v1/businesses') return Response.json(owns ? [{ id: business, verified: true, timezone: 'Europe/Madrid' }] : []);
    if (u.pathname === '/rest/v1/rpc/go_import_catalog_menu_services') {
      rpc.push({ body: JSON.parse(init.body), authorization: init.headers.Authorization });
      return Response.json({ imported: 1, services: [rpc.at(-1).body.p_items[0]] });
    }
    if (u.pathname === '/v1/responses') { providerCalls.push(JSON.parse(init.body)); return Response.json({}); }
    throw new Error(`Unexpected endpoint ${u.pathname}`);
  };
  const base = `http://127.0.0.1:${server.address().port}/businesses/${business}/catalog-import`;
  const post = (path, body, auth = true) => oldFetch(base + path, { method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer test' } : {}) }, body: JSON.stringify(body) });
  const item = { name: 'Corte', description: '', duration: 30, price: 25, capacity: 1 };
  try {
    assert.equal((await post('/confirm', { services: [item] }, false)).status, 401);
    assert.equal((await post('/ai/interpret', { text: 'Corte 25 €', consent: true, requestId:'44444444-4444-4444-8444-444444444444' }, false)).status, 401);
    for(const source of ['image','pdf','url'])assert.equal((await post('/extract',{source})).status,410);
    assert.equal((await post('/confirm', { services: [{ ...item, duration: null }] })).status, 400);
    assert.equal(rpc.length, 0);
    owns = false;
    assert.equal((await post('/confirm', { services: [item] })).status, 404);
    assert.equal((await post('/ai/interpret', { text: 'Corte 25 €', consent: true, requestId:'44444444-4444-4444-8444-444444444444' })).status, 404);
    assert.equal(rpc.length, 0);
    owns = true;
    const ai = await post('/ai/interpret', { text: 'Corte 25 €', consent: true, requestId:'44444444-4444-4444-8444-444444444444' });
    assert.equal(ai.status, 503);
    assert.equal((await ai.json()).code, 'CATALOG_AI_UNAVAILABLE');
    assert.equal(rpc.length, 0, 'Unavailable GO AI cannot import or call another service');
    assert.equal((await post('/ai/organize',{consent:false,requestId:'44444444-4444-4444-8444-444444444445',items:[{id:'p1',name:'Croquetas'}]})).status,400);
    assert.equal((await post('/ai/organize',{consent:true,requestId:'44444444-4444-4444-8444-444444444446',items:[{id:'p1',name:'Croquetas'}]})).status,503);
    assert.equal(providerCalls.length,0,'Category proposal uses no provider when the central budget cannot be verified');
    const result = await post('/confirm', { services: [item] });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).imported, 1);
    assert.deepEqual(rpc[0].body, { p_business_id: business, p_items: [item] });
    assert.equal(rpc[0].authorization, 'Bearer test');
    const product = { name: 'Croquetas', description: '', duration: 0, price: 8.5, capacity: 1, kind: 'product', category: 'Tapas', variant: '' };
    assert.equal((await post('/confirm', { services: [product] })).status, 200);
    assert.equal(rpc[1].body.p_items[0].kind, 'product');
    const orderedProduct={...product,menuSectionOrder:2,menuItemOrder:4,menuSourceOrder:8,categoryConfirmed:true};
    assert.equal((await post('/confirm',{services:[orderedProduct]})).status,200);
    assert.deepEqual(rpc[2].body.p_items[0],orderedProduct);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY; else process.env.SUPABASE_PUBLISHABLE_KEY = oldKey;
    await new Promise(resolve => server.close(resolve)); await dispose();
  }
});

test('category suggestions use the central ledger once, hide database IDs from the model, and never write products', async () => {
  const { module: source, dispose } = await compiled('src/lib/catalogAi.ts');
  const env = ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','GO_CENTRAL_AI_ENABLED','GO_CENTRAL_AI_TEST_MODE','GO_CENTRAL_AI_MODEL',
    'OPENAI_PROJECT_ID','OPENAI_ORGANIZATION_ID','OPENAI_API_KEY','GO_CENTRAL_AI_LEDGER_SECRET','GO_AI_USAGE_ENABLED','GO_AI_USAGE_SCHEMA_VERSION'];
  const old = Object.fromEntries(env.map(key=>[key,process.env[key]]));
  const oldFetch=globalThis.fetch, ledger=[], provider=[];
  Object.assign(process.env,{SUPABASE_URL:'https://supabase.invalid',SUPABASE_PUBLISHABLE_KEY:'test-public',GO_CENTRAL_AI_ENABLED:'true',
    GO_CENTRAL_AI_TEST_MODE:'true',GO_CENTRAL_AI_MODEL:'gpt-5.4-mini',OPENAI_PROJECT_ID:'proj_test',OPENAI_ORGANIZATION_ID:'org-test',
    OPENAI_API_KEY:'test-only-not-a-real-key',GO_CENTRAL_AI_LEDGER_SECRET:'x'.repeat(64)});
  delete process.env.GO_AI_USAGE_ENABLED; delete process.env.GO_AI_USAGE_SCHEMA_VERSION;
  globalThis.fetch=async(url,init)=>{
    const target=new URL(url);
    if(target.pathname==='/rest/v1/rpc/go_ai_test_control'){
      const request=JSON.parse(init.body);ledger.push(request);
      return Response.json(request.p_operation==='status'?{enabled:true,remainingMicroUsd:4_000_000}:{ok:true});
    }
    if(target.pathname==='/v1/responses'){
      const request=JSON.parse(init.body);provider.push(request);
      const input=JSON.parse(request.input);
      const items=input.map(row=>({id:row.id,category:row.id==='product_1'?'Entrantes':'Bebidas'}));
      return Response.json({status:'completed',model:'gpt-5.4-mini',usage:{input_tokens:50,output_tokens:20},
        output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({items})}]}]});
    }
    throw new Error(`Unexpected mocked request ${target.pathname}`);
  };
  try{
    await assert.rejects(()=>source.organizeCatalogCategories('Bearer owner',{consent:true,requestId:'44444444-4444-4444-8444-444444444448',items:[{id:'same',name:'Agua'},{id:'same',name:'Tarta'}]}),/distintos/);
    assert.equal(provider.length,0);assert.equal(ledger.length,0);
    const result=await source.organizeCatalogCategories('Bearer owner',{consent:true,requestId:'44444444-4444-4444-8444-444444444447',items:[
      {id:'private-db-id-1',name:'Croquetas',description:'Patata y jamón'},
      {id:'private-db-id-2',name:'Agua',description:''},
    ]});
    assert.deepEqual(result,[{id:'private-db-id-1',category:'Entrantes'},{id:'private-db-id-2',category:'Bebidas'}]);
    assert.equal(provider.length,1);
    assert.equal(provider[0].model,'gpt-5.4-mini');
    assert.deepEqual(provider[0].tools,[]);
    assert.equal(provider[0].store,false);
    assert.deepEqual(JSON.parse(provider[0].input),[
      {id:'product_1',name:'Croquetas',description:'Patata y jamón'},
      {id:'product_2',name:'Agua',description:''},
    ]);
    assert.equal(JSON.stringify(provider[0]).includes('private-db-id-1'),false);
    assert.deepEqual(ledger.map(row=>row.p_operation),['status','reserve','settle']);
    assert.equal(ledger[1].p_payload.maximum,200000);
    assert.ok(ledger[2].p_payload.cost>0);
  }finally{
    globalThis.fetch=oldFetch;
    for(const key of env) if(old[key]===undefined) delete process.env[key]; else process.env[key]=old[key];
    await dispose();
  }
});

test('menu metadata migration preserves product identity, photos and manually confirmed category order', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const business = '11111111-1111-4111-8111-111111111111';
  const owner = '22222222-2222-4222-8222-222222222222';
  const stranger = '33333333-3333-4333-8333-333333333333';
  const catalogMigration = await readFile('supabase/migrations/20261201200435_go_catalog_owner_photos_reviewed_updates.sql','utf8');
  const canonicalFunction = 'create or replace function'+catalogMigration.split('create or replace function')[1];
  const menuMigration = await readFile('supabase/migrations/20261203123000_go_catalog_menu_order_atomic_v1.sql','utf8');
  const save = items => db.query('select public.go_import_catalog_menu_services($1::uuid,$2::jsonb) result',[business,JSON.stringify(items)]);
  const user = async id => { await db.exec('reset role; set role authenticated'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]); };
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table public.businesses(id uuid primary key,owner_id uuid not null,verified boolean not null);
      create table public.business_settings(business_id uuid primary key,payload jsonb not null);
      create table public.services(id uuid primary key default gen_random_uuid(),business_id uuid not null,
        name text not null,description text,duration_minutes integer not null,price numeric(12,2),
        currency text not null,active boolean not null,ui_metadata jsonb not null);
      grant usage on schema public to authenticated; grant select on public.businesses to authenticated;`);
    await db.query('insert into public.businesses values($1,$2,true)',[business,owner]);
    await db.query('insert into public.business_settings values($1,$2::jsonb)',[business,JSON.stringify({services:[]})]);
    await db.exec(canonicalFunction); await db.exec(menuMigration);
    const products=[
      {name:'Croquetas',description:'',duration:0,price:8.5,capacity:1,kind:'product',category:'Entrantes',variant:'',menuSectionOrder:0,menuItemOrder:0,menuSourceOrder:0,categoryConfirmed:true},
      {name:'Tortilla',description:'',duration:0,price:7,capacity:1,kind:'product',category:'Entrantes',variant:'',menuSectionOrder:0,menuItemOrder:1,menuSourceOrder:1,categoryConfirmed:true},
      {name:'Agua',description:'',duration:0,price:2,capacity:1,kind:'product',category:'Bebidas',variant:'',menuSectionOrder:1,menuItemOrder:0,menuSourceOrder:2,categoryConfirmed:true},
    ];
    await user(stranger); await assert.rejects(()=>save(products),/Empresa no autorizada/);
    await user(owner); assert.equal((await save(products)).rows[0].result.imported,3);
    await db.exec('reset role');
    const ordered=(await db.query("select name,ui_metadata->>'menuSectionOrder' section_order,ui_metadata->>'menuItemOrder' item_order from services where business_id=$1 order by name",[business])).rows;
    assert.deepEqual(ordered.map(row=>[row.name,row.section_order,row.item_order]),[
      ['Agua','1','0'],['Croquetas','0','0'],['Tortilla','0','1'],
    ]);
    const prior=(await db.query("select id from services where name='Croquetas'")).rows[0].id;
    const photo='go-storage:'+business+'/44444444-4444-4444-8444-444444444444.jpg';
    await db.query('update public.services set ui_metadata=ui_metadata||$1::jsonb where id=$2',[JSON.stringify({photoUri:photo,photoUris:[photo,'demo-catalog:croquetas'],categoryConfirmed:true}),prior]);
    await user(owner);
    const duplicate={...products[0],menuSectionOrder:9,menuItemOrder:0,menuSourceOrder:9};
    assert.equal((await save([duplicate])).rows[0].result.imported,0);
    await db.exec('reset role');
    const preserved=(await db.query('select id,name,price,ui_metadata from services where id=$1',[prior])).rows[0];
    assert.equal(preserved.id,prior); assert.equal(preserved.ui_metadata.photoUri,photo); assert.deepEqual(preserved.ui_metadata.photoUris,[photo,'demo-catalog:croquetas']);
    assert.equal(preserved.ui_metadata.menuSectionOrder,0); assert.equal(preserved.ui_metadata.menuItemOrder,0);
    await user(owner);
    const suggestion={...products[0],name:'Croquetas de prueba',updateName:'Croquetas',category:'Postres',expectedCategory:'Entrantes',
      expectedPrice:8.5,expectedDescription:'',expectedVariant:'',organizeSuggestion:true,menuSectionOrder:2,menuItemOrder:0,menuSourceOrder:3};
    await assert.rejects(()=>save([suggestion]),/El catálogo cambió/);
    await db.exec('reset role');
    const final=(await db.query('select id,name,ui_metadata from services where id=$1',[prior])).rows[0];
    assert.equal(final.id,prior);assert.equal(final.name,'Croquetas');assert.equal(final.ui_metadata.category,'Entrantes');
    await db.query("update public.services set price=8.75,ui_metadata=ui_metadata||'{\"categoryConfirmed\":false}'::jsonb where id=$1",[prior]);
    await user(owner);
    await assert.rejects(()=>save([{...suggestion,category:'Postres',menuSectionOrder:2,expectedPrice:8.5}]),/El catálogo cambió/);
    await db.exec('reset role');
    const stale=(await db.query('select id,price,ui_metadata from services where id=$1',[prior])).rows[0];
    assert.equal(stale.id,prior);assert.equal(Number(stale.price),8.75);assert.equal(stale.ui_metadata.category,'Entrantes');
    await user(owner);
    const metadata={...suggestion,targetId:prior,menuMetadataOnly:true,expectedPrice:8.75,manualCategoryReview:true,name:'No debe renombrarse',price:999};
    assert.equal((await save([metadata])).rows[0].result.updated,1);
    await db.exec('reset role');
    const metadataSaved=(await db.query('select id,name,price,ui_metadata from services where id=$1',[prior])).rows[0];
    assert.equal(metadataSaved.name,'Croquetas');assert.equal(Number(metadataSaved.price),8.75);
    assert.equal(metadataSaved.ui_metadata.category,'Postres');assert.equal(metadataSaved.ui_metadata.photoUri,photo);
    assert.equal(metadataSaved.ui_metadata.menuSectionOrder,2);
    assert.equal((await db.query("select has_function_privilege('anon','public.go_import_catalog_menu_services(uuid,jsonb)','execute') allowed")).rows[0].allowed,false);
    await user(owner);
    const current={...metadata,expectedCategory:'Postres',category:'Especiales'};
    await assert.rejects(()=>save([current,{...current,targetId:stranger}]),/El catálogo cambió/);
    await db.exec('reset role');
    assert.equal((await db.query('select ui_metadata->>\'category\' category from services where id=$1',[prior])).rows[0].category,'Postres','All metadata writes roll back when one reviewed identity changed');
  } finally { await db.close(); }
});

test('atomic import preserves prior services, skips duplicates and rolls back an invalid batch', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const business = '11111111-1111-4111-8111-111111111111';
  const owner = '22222222-2222-4222-8222-222222222222';
  const stranger = '33333333-3333-4333-8333-333333333333';
  const sql = await readFile('supabase/migrations/20261125232825_go_catalog_import_atomic_v1.sql', 'utf8');
  const rpc = items => db.query('select public.go_import_catalog_services($1::uuid,$2::jsonb) result', [business, JSON.stringify(items)]);
  const user = async id => { await db.exec('reset role; set role authenticated'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]); };
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table public.businesses(id uuid primary key, owner_id uuid not null, verified boolean not null);
      create table public.business_settings(business_id uuid primary key, payload jsonb not null);
      create table public.services(id uuid primary key default gen_random_uuid(), business_id uuid not null,
        name text not null, description text, duration_minutes integer not null, price numeric(12,2),
        currency text not null, active boolean not null, ui_metadata jsonb not null);
      alter table public.business_settings enable row level security;
      alter table public.services enable row level security;
      grant usage on schema public to authenticated;
      grant select on public.businesses to authenticated;`);
    await db.query('insert into public.businesses values($1,$2,true)', [business,owner]);
    await db.query('insert into public.business_settings values($1,$2::jsonb)',
      [business,JSON.stringify({businessId:business,subId:'peluqueria',services:[{name:'Tinte',price:45,duration:60}]})]);
    await db.exec(sql);
    const item = {name:'Corte',price:25.5,duration:30,description:'',capacity:1};
    await user(stranger);
    await assert.rejects(() => rpc([item]), /Empresa no autorizada/);
    await user(owner);
    const first = (await rpc([item,{...item,name:'CORTE'}])).rows[0].result;
    assert.equal(first.imported,1);
    assert.equal((await rpc([item])).rows[0].result.imported,0);
    await assert.rejects(() => rpc([{...item,name:'Peinado'}, {...item,name:'Corte largo',duration:0}]),
      /Revisa los servicios|Precio o duración/);
    await db.exec('reset role');
    const settings = (await db.query('select payload from public.business_settings where business_id=$1',[business])).rows[0].payload;
    const rows = (await db.query('select name,price,ui_metadata from public.services where business_id=$1',[business])).rows;
    assert.deepEqual(settings.services.map(s=>s.name), ['Tinte','Corte']);
    assert.deepEqual(rows.map(s=>s.name), ['Corte']);
    assert.equal(rows[0].ui_metadata.type,'peluqueria');
    assert.equal(Number(rows[0].price),25.5);
  } finally { await db.close(); }
});

test('product import remains atomic and outside bookable services configuration', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const business = '11111111-1111-4111-8111-111111111111';
  const owner = '22222222-2222-4222-8222-222222222222';
  const sql = 'create or replace function'+(await readFile('supabase/migrations/20261201200435_go_catalog_owner_photos_reviewed_updates.sql','utf8')).split('create or replace function')[1];
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table public.businesses(id uuid primary key, owner_id uuid not null, verified boolean not null);
      create table public.business_settings(business_id uuid primary key, payload jsonb not null);
      create table public.services(id uuid primary key default gen_random_uuid(), business_id uuid not null,
        name text not null, description text, duration_minutes integer not null, price numeric(12,2),
        currency text not null, active boolean not null, ui_metadata jsonb not null);
      grant usage on schema public to authenticated; grant select on public.businesses to authenticated;`);
    await db.query('insert into public.businesses values($1,$2,true)', [business, owner]);
    await db.query('insert into public.business_settings values($1,$2::jsonb)', [business, JSON.stringify({ services: [] })]);
    await db.exec(sql);
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
    const product = { name: 'Croquetas', description: '', price: 8.5, duration: 0, capacity: 1,
      kind: 'product', category: 'Tapas', variant: '' };
    const invoke = items => db.query('select public.go_import_catalog_services($1::uuid,$2::jsonb) result', [business, JSON.stringify(items)]);
    assert.equal((await invoke([product])).rows[0].result.imported, 1);
    assert.equal((await invoke([product])).rows[0].result.imported, 0);
    await db.exec('reset role');
    const prior=(await db.query('select id from services where business_id=$1',[business])).rows[0].id;
    await db.query('update services set ui_metadata=ui_metadata||$1::jsonb where id=$2',[JSON.stringify({photoUri:'go-storage:'+business+'/33333333-3333-4333-8333-333333333333.jpg'}),prior]);
    await db.exec('set role authenticated');
    const update=await invoke([{...product,name:'Croquetas caseras',price:9,updateName:'Croquetas'}]);
    assert.equal(update.rows[0].result.updated,1);
    await db.exec('reset role');
    const after=(await db.query('select id,name,price,ui_metadata from services where id=$1',[prior])).rows[0];
    assert.equal(after.id,prior);assert.equal(after.name,'Croquetas caseras');assert.equal(Number(after.price),9);assert.ok(after.ui_metadata.photoUri);
    await db.exec('set role authenticated');

    assert.equal((await invoke([{ ...product, variant: 'Grande' }])).rows[0].result.imported, 1);
    await assert.rejects(() => invoke([{ ...product, name: 'Tortilla' }, { ...product, name: 'Paella', price: -1 }]));
    await db.exec('reset role');
    const row = (await db.query("select duration_minutes,ui_metadata from public.services where ui_metadata->>'variant'='' ")).rows[0];
    const payload = (await db.query('select payload from public.business_settings')).rows[0].payload;
    assert.equal(row.duration_minutes, 0);
    assert.equal(row.ui_metadata.catalogKind, 'product');
    assert.equal(row.ui_metadata.category, 'Tapas');
    assert.deepEqual(payload.services, []);
    assert.equal((await db.query('select count(*)::integer n from public.services')).rows[0].n, 2);
  } finally { await db.close(); }
});

test('document intake rejects wrong MIME, oversized and decompression-prone images before OCR', async () => {
  const { module: doc, dispose } = await compiled('src/lib/catalogDocument.ts');
  try {
    const png = Buffer.alloc(100);
    Buffer.from([137,80,78,71,13,10,26,10]).copy(png);
    png.writeUInt32BE(500, 16); png.writeUInt32BE(500, 20);
    assert.equal(doc.catalogDocumentBytes('image', 'image/png', png.toString('base64')).length, 100);
    assert.throws(() => doc.catalogDocumentBytes('image', 'image/jpeg', png.toString('base64')), /JPG|PNG/);
    png.writeUInt32BE(6001, 16);
    assert.throws(() => doc.catalogDocumentBytes('image', 'image/png', png.toString('base64')), /resolución/);
    const pdf = Buffer.from('%PDF-1.7\nsynthetic document');
    assert.equal(doc.catalogDocumentBytes('pdf', 'application/pdf', pdf.toString('base64')).length, pdf.length);
    assert.throws(() => doc.catalogDocumentBytes('pdf', 'image/png', pdf.toString('base64')));
    assert.throws(() => doc.catalogDocumentBytes('pdf', 'application/pdf', '%%%'));
    const tsv = 'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n'
      + '5\t1\t1\t1\t1\t1\t10\t20\t80\t20\t92\tCroquetas\n'
      + '5\t1\t2\t1\t1\t1\t260\t20\t50\t20\t94\t8,50\n'
      + '5\t1\t2\t1\t1\t2\t320\t20\t15\t20\t95\t€\n';
    assert.equal(doc.catalogTsvText(tsv), 'Croquetas 8,50 €');
  } finally { await dispose(); }
});

test('catalog usage is aggregate and admin-only in an isolated database', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const business = '11111111-1111-4111-8111-111111111111';
  const owner = '22222222-2222-4222-8222-222222222222';
  const admin = '33333333-3333-4333-8333-333333333333';
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
      create table public.businesses(id uuid primary key,owner_id uuid,verified boolean);
      create table public.admin_memberships(user_id uuid primary key,active boolean,permissions text[]);
      grant usage on schema public to authenticated;`);
    await db.query('insert into public.businesses values($1,$2,true)', [business, owner]);
    await db.query("insert into public.admin_memberships values($1,true,array['admin.access'])", [admin]);
    await db.exec(await readFile('supabase/migrations/20261126003000_go_catalog_import_usage_v1.sql','utf8'));
    const become = async id => { await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]); };
    const record = (method, outcome) => db.query('select public.go_catalog_import_record($1::uuid,$2,$3)', [business,method,outcome]);
    await become(admin);
    await assert.rejects(() => record('ocr','success'), /Empresa no autorizada/);
    await become(owner);
    await record('ocr','success'); await record('direct','insufficient');
    await assert.rejects(() => db.query('select public.go_catalog_import_usage()'), /ADMIN no autorizado/);
    await become(admin);
    const rows = (await db.query('select public.go_catalog_import_usage() usage')).rows[0].usage;
    assert.equal(rows.length, 2);
    assert.equal(rows.find(row => row.method === 'ocr').count, 1);
    assert.equal(JSON.stringify(rows).includes(owner), false);
  } finally { await db.close(); }
});

test('document pipeline OCRs only the image-only PDF page and cleans temporary files (simulated CLI)', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'go-catalog-test-'));
  const outfile = path.join(dir, 'module.mjs');
  const calls = [];
  globalThis.__catalogCliCalls = calls;
  globalThis.__catalogCliMode = 'mixed';
  try {
    await build({ entryPoints: ['src/lib/catalogDocument.ts'], outfile, bundle: true, platform: 'node', format: 'esm',
      banner: { js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);" },
      plugins: [{ name: 'synthetic-cli', setup(build) {
        build.onResolve({ filter: /^node:child_process$/ }, () => ({ path: 'cli', namespace: 'synthetic' }));
        build.onLoad({ filter: /.*/, namespace: 'synthetic' }, () => ({ loader: 'js', contents: `
          import {promisify} from 'node:util';
          export function execFile(){}
          execFile[promisify.custom]=async(cmd,args)=>{
            globalThis.__catalogCliCalls.push([cmd,...args]);
            if(cmd==='pdfinfo')return {stdout:globalThis.__catalogCliMode==='direct'?'Pages: 2\\n':'Pages: 3\\n'};
            if(cmd==='pdftotext')return {stdout:globalThis.__catalogCliMode==='direct'?(args[1]==='1'?'Tinte 45,00 € 60 min':'Peinado 20,00 € 30 min'):args[1]==='2'?'':args[1]==='1'?'Tinte 45,00 € 60 min':'Peinado 20,00 € 30 min'};
            if(cmd==='tesseract')return {stdout:'level\\tpage_num\\tblock_num\\tpar_num\\tline_num\\tword_num\\tleft\\ttop\\twidth\\theight\\tconf\\ttext\\n5\\t1\\t1\\t1\\t1\\t1\\t10\\t20\\t80\\t20\\t90\\tCroquetas\\n5\\t1\\t2\\t1\\t1\\t1\\t200\\t20\\t60\\t20\\t90\\t8,50\\n5\\t1\\t2\\t1\\t1\\t2\\t270\\t20\\t10\\t20\\t90\\t€\\n'};
            if(cmd==='pdftoppm')return {stdout:''};
            throw Error('unexpected CLI');
          }` }));
      } }] });
    const doc = await import(pathToFileURL(outfile));
    const before = (await readdir(tmpdir())).filter(name => name.startsWith('go-catalog-')).sort();
    const result = await doc.extractCatalogDocument('pdf','application/pdf',Buffer.from('%PDF-1.7\nsynthetic').toString('base64'));
    assert.equal(result.method, 'mixed');
    assert.deepEqual(result.services.map(row => row.name), ['Tinte','Croquetas','Peinado']);
    assert.equal(calls.filter(row => row[0] === 'tesseract').length, 2);
    assert.equal(calls.filter(row => row[0] === 'pdftotext').length, 3);
    assert.deepEqual((await readdir(tmpdir())).filter(name => name.startsWith('go-catalog-')).sort(), before);
    globalThis.__catalogCliMode = 'direct'; calls.length = 0;
    const direct = await doc.extractCatalogDocument('pdf','application/pdf',Buffer.from('%PDF-1.7\nsynthetic').toString('base64'));
    assert.equal(direct.method, 'direct');
    assert.deepEqual(direct.services.map(row => row.name), ['Tinte','Peinado']);
    assert.equal(calls.filter(row => row[0] === 'tesseract').length, 0);
    const png = Buffer.alloc(100);
    Buffer.from([137,80,78,71,13,10,26,10]).copy(png);
    png.writeUInt32BE(500, 16); png.writeUInt32BE(500, 20);
    const image = await doc.extractCatalogDocument('image','image/png',png.toString('base64'));
    assert.equal(image.method, 'ocr');
    assert.deepEqual(image.services.map(row => row.name), ['Croquetas']);
  } finally { delete globalThis.__catalogCliCalls; delete globalThis.__catalogCliMode; await rm(dir, { recursive: true, force: true }); }
});
