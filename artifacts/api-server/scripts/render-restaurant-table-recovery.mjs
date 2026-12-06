import assert from 'node:assert/strict';
const changed=[['go_booking_timeline_private','plan','uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid'],
 ['go_reservation_negotiation','receipt','uuid']];
const triggers=['zzz_restaurant_booking','zzz_restaurant_table_booking'];
const constraints=['restaurant_service_optional','booking_service_snapshot_shape'];
export const restaurantTableRecoveryPostimageSql=`
select n.nspname schema,p.proname name,'function' kind,md5(pg_get_functiondef(p.oid)) md5
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where (n.nspname='go_booking_timeline_private' and p.proname='plan')
 or (n.nspname='go_reservation_negotiation' and p.proname='receipt')
union all select 'public',tgname,'trigger',md5(pg_get_triggerdef(oid)) from pg_trigger
where tgrelid='public.bookings'::regclass and tgname in ('zzz_restaurant_booking','zzz_restaurant_table_booking')
union all select 'public',conname,'constraint',md5(pg_get_constraintdef(oid)) from pg_constraint
where conrelid='public.bookings'::regclass and conname in ('restaurant_service_optional','booking_service_snapshot_shape')`;

/** Containment always retains canonical reservations, snapshots and history. */
export const restaurantTableContainmentSql=`begin;
revoke execute on function public.go_restaurant_tables(uuid,date,integer,timestamptz),
 public.go_create_restaurant_table_booking(uuid,integer,text,timestamptz,text,jsonb,text) from authenticated;
notify pgrst,'reload schema';
commit;`;

/** Full structural recovery refuses service-free data and concurrent edits. */
export function renderRestaurantTableRecovery(preimage,postimage){
 const restores=changed.map(([schema,name,args])=>{
  const previous=preimage.functions.find(f=>f.schema===schema&&f.name===name);
  const current=postimage.find(f=>f.schema===schema&&f.name===name);
  assert.ok(previous?.definition.startsWith('CREATE OR REPLACE FUNCTION '+schema+'.'+name+'('));
  assert.match(current?.md5??'',/^[a-f0-9]{32}$/);
  return {definition:previous.definition,check:`if md5(pg_get_functiondef('${schema}.${name}(${args})'::regprocedure)) is distinct from '${current.md5}' then raise exception 'RESTAURANT_RECOVERY_CONCURRENT_CHANGE';end if;`};
 });
 const objectChecks=[...triggers.map(name=>({name,kind:'trigger',query:`select md5(pg_get_triggerdef(oid)) from pg_trigger where tgrelid='public.bookings'::regclass and tgname='${name}'`})),
  ...constraints.map(name=>({name,kind:'constraint',query:`select md5(pg_get_constraintdef(oid)) from pg_constraint where conrelid='public.bookings'::regclass and conname='${name}'`}))].map(({name,kind,query})=>{
  const current=postimage.find(f=>f.name===name&&f.kind===kind);assert.match(current?.md5??'',/^[a-f0-9]{32}$/);
  return `if (${query}) is distinct from '${current.md5}' then raise exception 'RESTAURANT_RECOVERY_CONCURRENT_CHANGE';end if;`;
 });
 const shape=preimage.constraints.find(c=>c.name==='booking_service_snapshot_shape');
 const trigger=preimage.triggers.find(t=>t.name==='zzz_restaurant_booking');
 assert.ok(shape?.definition.startsWith('CHECK '));assert.ok(trigger?.definition.startsWith('CREATE TRIGGER zzz_restaurant_booking '));
 return `begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
lock table public.bookings in access exclusive mode;
do $$ begin
 if exists(select 1 from public.bookings where service_id is null) then raise exception 'RESTAURANT_RECOVERY_WOULD_AFFECT_RESERVATIONS';end if;
 ${restores.map(r=>r.check).join('\n ')}
 ${objectChecks.join('\n ')}
end $$;
drop trigger zzz_restaurant_table_booking on public.bookings;
${restores.map(r=>r.definition+';').join('\n')}
${trigger.definition.replace('CREATE TRIGGER ', 'CREATE OR REPLACE TRIGGER ')};
alter table public.bookings drop constraint restaurant_service_optional;
alter table public.bookings drop constraint booking_service_snapshot_shape;
alter table public.bookings add constraint booking_service_snapshot_shape ${shape.definition};
alter table public.bookings alter column service_id set not null;
drop function public.go_restaurant_tables(uuid,date,integer,timestamptz);
drop function public.go_create_restaurant_table_booking(uuid,integer,text,timestamptz,text,jsonb,text);
drop function go_restaurant_private.require_table_admin();
drop function go_restaurant_private.guard_table_booking_v1();
drop function go_booking_timeline_private.plan_before_restaurant_table_v1(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid);
notify pgrst,'reload schema';
commit;`;
}
