import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import * as f from '../../tests/helpers/go-print-fixture.mjs';

// PGlite is a TEST TOOL, not an application dependency or a remote connection.
// Install the pinned tool as documented in docs/GO_IMPRIMIR_ETAPA1.md.
const moduleUrl = process.env.GO_PRINT_PGLITE_MODULE
  ? pathToFileURL(process.env.GO_PRINT_PGLITE_MODULE).href
  : new URL('../../../../.cache/go-print-pg17/node_modules/@electric-sql/pglite/dist/index.js', import.meta.url).href;
const { PGlite } = await import(moduleUrl);
const id = index => `bbbbbbbb-bbbb-4bbb-8bbb-${String(index).padStart(12,'0')}`;

test('GO Print migration: PostgreSQL constraints, RLS, storage and lifecycle', async t => {
  const db = new PGlite();
  const query = (sql, params = []) => db.query(sql, params);
  const denied = (sql, params = [], code = '42501') => assert.rejects(query(sql, params), error => error.code === code);
  async function role(userId, work, anonymous = false, dbRole = 'authenticated') {
    await query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [userId, JSON.stringify({ is_anonymous: anonymous })]);
    await db.exec(`set role ${dbRole}`);
    try { return await work(); } finally { await db.exec('reset role'); }
  }
  async function createOrder(orderId, business = f.ids.business, option = f.ids.option, customer = f.ids.customer) {
    await query(`insert into public.print_orders(id,business_id,customer_id,print_option_id,copies,language,currency,requested_deadline_at)
      values($1,$2,$3,$4,2,'es','EUR',now()+interval '3 hours')`, [orderId,business,customer,option]);
  }
  async function createDocument(docId, orderId, business = f.ids.business) {
    const key = `${business}/${orderId}/${docId}/test.pdf`;
    await query(`insert into public.print_documents(id,business_id,order_id,original_name,mime_type,size_bytes,storage_key,expires_at)
      values($1,$2,$3,'test.pdf','application/pdf',100,$4,now()+interval '1 day')`, [docId,business,orderId,key]);
    await query("insert into storage.objects(bucket_id,name) values('go-print-documents',$1)", [key]);
  }
  const validateDocument = docId => query(`update public.print_documents set status='validated',sha256=$2,page_count=3,validated_at=now() where id=$1`, [docId,'a'.repeat(64)]);
  async function offerAndApprove(orderId) {
    await query("update public.print_orders set status='pendiente_revision' where id=$1", [orderId]);
    await query("update public.print_orders set quote_status='quoted',price_minor=100 where id=$1", [orderId]);
    await query("update public.print_orders set quote_status='agreed',customer_approved_at=now() where id=$1", [orderId]);
  }
  const accept = orderId => query(`update public.print_orders set status='aceptado',confirmed_deadline_at=requested_deadline_at,
    capacity_slot_id=$2,reserved_units=6 where id=$1`, [orderId,f.ids.slot]);
  try {
    await db.exec(await readFile(new URL('./go-print-bootstrap.sql', import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../migrations/20261014224133_go_print_stage1.sql', import.meta.url),'utf8'));
    await query('insert into auth.users(id) values($1),($2),($3)', [f.ids.owner,f.ids.customer,f.ids.otherCustomer]);
    await query('insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)', [f.ids.business,f.ids.owner,f.ids.otherBusiness,f.ids.otherCustomer]);
    await query(`insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies)
      values($1,'test-a',true,'Europe/Madrid',30,7,100),($2,'test-b',true,'Europe/Madrid',30,7,100)`, [f.ids.business,f.ids.otherBusiness]);
    await query(`insert into public.print_options(id,business_id,label,options,active,currency)
      values($1,$2,'Test',$3,true,'EUR'),($4,$5,'Test',$3,true,'EUR')`, [f.ids.option,f.ids.business,f.options,id(1),f.ids.otherBusiness]);
    await query(`insert into public.print_capacity_slots(id,business_id,starts_at,ends_at,enabled,max_orders,max_units)
      values($1,$2,now()+interval '1 hour',now()+interval '2 hours',true,1,6)`, [f.ids.slot,f.ids.business]);
    await query('insert into public.print_drawers(id,business_id,number,enabled) values($1,$2,1,true),($3,$4,1,true)', [f.ids.drawer,f.ids.business,id(2),f.ids.otherBusiness]);
    await createOrder(f.ids.order); await createOrder(id(3)); await createOrder(id(4),f.ids.otherBusiness,id(1),f.ids.otherCustomer);
    await createDocument(f.ids.document,f.ids.order); await createDocument(id(5),id(3)); await createDocument(id(6),id(4),f.ids.otherBusiness);

    await t.test('a trusted server role can persist quarantined orders without exposing a public write path', async () => {
      await role('', () => createOrder(id(10)), false, 'service_role');
      await role('', () => createDocument(id(11),id(10)), false, 'service_role');
    });

    await t.test('customers read only their orders; another shop owner sees no rows from this business', async () => {
      await role(f.ids.customer, async () => assert.equal((await query('select id from public.print_orders')).rows.length, 3));
      await role(f.ids.otherCustomer, async () => {
        assert.equal((await query('select id from public.print_orders')).rows.length, 1);
        assert.equal((await query('select id from public.print_documents where business_id=$1',[f.ids.business])).rows.length, 0);
      });
      await role(f.ids.owner, async () => assert.equal((await query('select id from public.print_orders')).rows.length, 3));
    });
    await t.test('signed-out users have no print data access and no one can read private token hashes', async () => {
      await role('', () => denied('select * from public.print_orders'), false, 'anon');
      await role(f.ids.customer, () => denied('select * from go_print_private.order_secrets'));
    });
    await t.test('client writes, self-validation, forged business and capacity counter changes are denied', async () => {
      await role(f.ids.customer, async () => {
        await denied("update public.print_orders set status='aceptado' where id=$1",[f.ids.order]);
        await denied("update public.print_documents set status='validated' where id=$1",[f.ids.document]);
        await denied('update public.print_capacity_slots set reserved_units=0');
        await denied("insert into storage.objects(bucket_id,name) values('go-print-documents','forged')");
      });
      await role(f.ids.owner, () => denied("update public.print_orders set business_id=$1 where id=$2",[f.ids.otherBusiness,f.ids.order]));
    });
    await t.test('owner revocation and anonymous identities cannot gain staff access', async () => {
      await role(f.ids.owner, async () => assert.equal((await query('select id from public.print_orders')).rows.length, 0), true);
      await query('update public.businesses set verified=false where id=$1',[f.ids.business]);
      await role(f.ids.owner, async () => assert.equal((await query('select id from public.print_orders')).rows.length, 0));
      await query('update public.businesses set verified=true where id=$1',[f.ids.business]);
    });
    await t.test('private storage hides quarantined and foreign files, allowing only own validated files', async () => {
      await role(f.ids.customer, async () => assert.equal((await query('select * from storage.objects')).rows.length, 0));
      await validateDocument(f.ids.document);
      await role(f.ids.customer, async () => assert.equal((await query('select * from storage.objects')).rows.length, 1));
      await role(f.ids.otherCustomer, async () => assert.equal((await query('select * from storage.objects')).rows.length, 0));
      await role('', async () => assert.equal((await query('select * from storage.objects')).rows.length, 0), false, 'anon');
      await role(f.ids.customer, async () => {
        assert.equal((await query("delete from storage.objects where bucket_id='go-print-documents' returning id")).rows.length,0);
        assert.equal((await query("update storage.objects set name='tampered' where bucket_id='go-print-documents' returning id")).rows.length,0);
      });
      assert.equal((await query("select public from storage.buckets where id='go-print-documents'")).rows[0].public,false);
    });
    await t.test('SQL enforces integer quantities, lead time, future dates and matching business resources', async () => {
      await denied(`insert into public.print_orders(business_id,customer_id,print_option_id,copies,language,currency,requested_deadline_at)
        values($1,$2,$3,101,'es','EUR',now()+interval '3 hours')`,[f.ids.business,f.ids.customer,f.ids.option],'23514');
      await denied(`insert into public.print_orders(business_id,customer_id,print_option_id,copies,language,currency,requested_deadline_at)
        values($1,$2,$3,1,'es','EUR',now()+interval '29 minutes')`,[f.ids.business,f.ids.customer,f.ids.option],'23514');
      await denied(`insert into public.print_orders(business_id,customer_id,print_option_id,copies,language,currency,requested_deadline_at)
        values($1,$2,$3,1,'es','EUR',now()-interval '1 hour')`,[f.ids.business,f.ids.customer,f.ids.option],'23514');
      await denied(`insert into public.print_orders(business_id,customer_id,print_option_id,copies,language,currency,requested_deadline_at)
        values($1,$2,$3,1,'es','EUR',now()+interval '3 hours')`,[f.ids.business,f.ids.customer,id(1)],'23514');
      await denied(`insert into public.print_documents(business_id,order_id,original_name,mime_type,size_bytes,storage_key,expires_at)
        values($1,$2,'test.pdf','application/pdf',100,'wrong',now()+interval '1 day')`,[f.ids.otherBusiness,f.ids.order],'P0002');
    });
    await t.test('SQL rejects status skips and preserves the configured option snapshot', async () => {
      await denied("update public.print_orders set status='preparado' where id=$1",[f.ids.order],'23514');
      await query("update public.print_options set options=jsonb_set(options,'{paper_type}','\"CHANGED\"') where id=$1",[f.ids.option]);
      assert.deepEqual((await query('select options_snapshot from public.print_orders where id=$1',[f.ids.order])).rows[0].options_snapshot,f.options);
    });
    await t.test('SQL rejects overlapping capacity windows and premature drawer assignment', async () => {
      await denied(`insert into public.print_capacity_slots(business_id,starts_at,ends_at,enabled,max_orders,max_units)
        values($1,now()+interval '90 minutes',now()+interval '3 hours',true,1,6)`,[f.ids.business],'23514');
      await denied('update public.print_orders set drawer_id=$2 where id=$1',[f.ids.order,f.ids.drawer],'23514');
    });
    await t.test('document checks enforce quarantine, retention, per-order count and total bytes', async () => {
      await denied("update public.print_documents set status='validated' where id=$1",[id(11)],'23514');
      await denied(`insert into public.print_documents(id,business_id,order_id,original_name,mime_type,size_bytes,storage_key,expires_at)
        values($1,$2,$3,'test.pdf','application/pdf',100,$4,now()+interval '31 days')`,[id(19),f.ids.business,id(10),`${f.ids.business}/${id(10)}/${id(19)}/test.pdf`],'23514');
      for (let index=20;index<24;index++) await createDocument(id(index),id(10));
      await assert.rejects(createDocument(id(24),id(10)), error => error.code==='23514');
      await createOrder(id(30));
      for (let index=31;index<33;index++) {
        await query(`insert into public.print_documents(id,business_id,order_id,original_name,mime_type,size_bytes,storage_key,expires_at)
          values($1,$2,$3,'large.pdf','application/pdf',20971520,$4,now()+interval '1 day')`,[id(index),f.ids.business,id(30),`${f.ids.business}/${id(30)}/${id(index)}/large.pdf`]);
      }
      await denied(`insert into public.print_documents(id,business_id,order_id,original_name,mime_type,size_bytes,storage_key,expires_at)
        values($1,$2,$3,'large.pdf','application/pdf',20971520,$4,now()+interval '1 day')`,[id(33),f.ids.business,id(30),`${f.ids.business}/${id(30)}/${id(33)}/large.pdf`],'23514');
    });
    await t.test('SQL refuses approval without an offered quote, changed agreed terms and acceptance of quarantine', async () => {
      await denied("update public.print_orders set quote_status='agreed',price_minor=100,customer_approved_at=now() where id=$1",[id(10)],'23514');
      await offerAndApprove(id(10));
      await denied('update public.print_orders set price_minor=200 where id=$1',[id(10)],'23514');
      await denied(acceptSql(),[id(10),f.ids.slot],'23514');
    });
    await t.test('capacity is reserved once; another accepted order cannot exceed the slot', async () => {
      await offerAndApprove(f.ids.order); await offerAndApprove(id(3)); await validateDocument(id(5));
      await accept(f.ids.order);
      await denied(acceptSql(),[id(3),f.ids.slot],'23514');
      const row = (await query('select reserved_orders,reserved_units from public.print_capacity_slots where id=$1',[f.ids.slot])).rows[0];
      assert.deepEqual(row,{reserved_orders:1,reserved_units:6});
      assert.equal((await query('select status from public.print_orders where id=$1',[id(3)])).rows[0].status,'pendiente_revision');
    });
    await t.test('accepted terms are immutable and preparation atomically frees capacity', async () => {
      await denied('update public.print_orders set price_minor=200 where id=$1',[f.ids.order],'23514');
      await query("update public.print_orders set status='en_produccion' where id=$1",[f.ids.order]);
      await query("update public.print_orders set status='preparado',drawer_id=$2 where id=$1",[f.ids.order,f.ids.drawer]);
      assert.equal((await query('select reserved_orders from public.print_capacity_slots where id=$1',[f.ids.slot])).rows[0].reserved_orders,0);
    });
    await t.test('one prepared order occupies a drawer; failed assignment rolls back capacity release', async () => {
      await accept(id(3)); await query("update public.print_orders set status='en_produccion' where id=$1",[id(3)]);
      await denied("update public.print_orders set status='preparado',drawer_id=$2 where id=$1",[id(3),f.ids.drawer],'23505');
      assert.equal((await query('select reserved_orders from public.print_capacity_slots where id=$1',[f.ids.slot])).rows[0].reserved_orders,1);
      await query("update public.print_orders set status='entregado' where id=$1",[f.ids.order]);
      await query("update public.print_orders set status='preparado',drawer_id=$2 where id=$1",[id(3),f.ids.drawer]);
      await denied("update public.print_orders set status='recibido' where id=$1",[f.ids.order],'23514');
    });
    await t.test('audit history is generated and remains private to the shop owner', async () => {
      const history = (await query('select to_status from public.print_order_events where order_id=$1 order by occurred_at,id',[f.ids.order])).rows;
      assert.equal(history.length,6);
      assert.deepEqual(new Set(history.map(row=>row.to_status)),new Set(['recibido','pendiente_revision','aceptado','en_produccion','preparado','entregado']));
      await role(f.ids.customer, async () => assert.equal((await query('select * from public.print_order_events')).rows.length,0));
      await role(f.ids.owner, async () => assert.ok((await query('select * from public.print_order_events')).rows.length>0));
    });
    await t.test('cancellation releases capacity and terminal orders cannot be reopened', async () => {
      await createOrder(id(40)); await createDocument(id(41),id(40)); await validateDocument(id(41)); await offerAndApprove(id(40)); await accept(id(40));
      await query("update public.print_orders set status='cancelado' where id=$1",[id(40)]);
      assert.deepEqual((await query('select reserved_orders,reserved_units from public.print_capacity_slots where id=$1',[f.ids.slot])).rows[0],{reserved_orders:0,reserved_units:0});
      await denied("update public.print_orders set status='pendiente_revision' where id=$1",[id(40)],'23514');
    });
  } finally { await db.close(); }
});
function acceptSql() { return `update public.print_orders set status='aceptado',confirmed_deadline_at=requested_deadline_at,capacity_slot_id=$2,reserved_units=6 where id=$1`; }
