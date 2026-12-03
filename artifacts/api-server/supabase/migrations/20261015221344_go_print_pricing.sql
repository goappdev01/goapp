-- GO Imprimir pricing. Prepared locally only; no production execution authorised.
-- Existing guest, business, document and approval rules remain in force.
begin;

alter table public.print_orders
  add column pricing_mode text not null default 'special' check (pricing_mode in ('automatic','special')),
  add column auto_price_confirmed boolean not null default false;

create table public.print_tariff_books (
  business_id uuid primary key references public.print_shops(business_id) on delete restrict,
  version integer not null check (version>=1),
  currency text not null check (currency='EUR'),
  items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items)<=500),
  updated_at timestamptz not null default now()
);

create table go_print_private.order_pricing (
  business_id uuid not null,
  order_id uuid not null,
  mode text not null check (mode in ('automatic','special')),
  revision integer not null default 1 check (revision>=1),
  lines jsonb not null check (jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 5),
  accepted_snapshot jsonb check (jsonb_typeof(accepted_snapshot)='object'),
  accepted_hash text check (accepted_hash ~ '^[a-f0-9]{64}$'),
  accepted_at timestamptz,
  primary key (business_id,order_id),
  foreign key (order_id,business_id) references public.print_orders(id,business_id) on delete restrict,
  check ((accepted_snapshot is null and accepted_hash is null and accepted_at is null)
    or (accepted_snapshot is not null and accepted_hash is not null and accepted_at is not null))
);

alter table public.print_tariff_books enable row level security;
alter table public.print_tariff_books force row level security;
alter table go_print_private.order_pricing enable row level security;
alter table go_print_private.order_pricing force row level security;
revoke all on public.print_tariff_books,go_print_private.order_pricing from public,anon,authenticated,service_role;
grant select,insert,update on public.print_tariff_books,go_print_private.order_pricing to go_print_backend;
grant insert,update on public.print_options to go_print_backend;

create policy print_tariffs_read on public.print_tariff_books for select to go_print_backend
  using (business_id=nullif(current_setting('go_print.business_id',true),'')::uuid);
create policy print_tariffs_insert on public.print_tariff_books for insert to go_print_backend
  with check (business_id=nullif(current_setting('go_print.business_id',true),'')::uuid
    and (select go_print_private.can_manage(business_id)));
create policy print_tariffs_update on public.print_tariff_books for update to go_print_backend
  using (business_id=nullif(current_setting('go_print.business_id',true),'')::uuid
    and (select go_print_private.can_manage(business_id)))
  with check (business_id=nullif(current_setting('go_print.business_id',true),'')::uuid
    and (select go_print_private.can_manage(business_id)));
create policy print_pricing_scope on go_print_private.order_pricing for all to go_print_backend
  using (business_id=nullif(current_setting('go_print.business_id',true),'')::uuid)
  with check (business_id=nullif(current_setting('go_print.business_id',true),'')::uuid);

create function go_print_private.guard_tariff_book() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' and new.version<>1 then
    raise exception 'Initial tariff version must be one' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.business_id<>old.business_id or new.version::bigint<>old.version::bigint+1) then
    raise exception 'Tariff identity and version conflict' using errcode='23514';
  end if;
  new.updated_at:=now();
  return new;
end;
$$;
create trigger print_tariff_book_guard before insert or update on public.print_tariff_books
  for each row execute function go_print_private.guard_tariff_book();

create function go_print_private.guard_order_pricing() returns trigger
language plpgsql security invoker set search_path='' as $$
declare target public.print_orders; line jsonb; option_row public.print_options; seen uuid[]:='{}'; document_id uuid;
begin
  select * into strict target from public.print_orders where id=new.order_id and business_id=new.business_id for update;
  if new.mode<>target.pricing_mode then raise exception 'Pricing mode disagrees with order' using errcode='23514'; end if;
  if tg_op='INSERT' then
    if new.revision<>1 or new.accepted_snapshot is not null then
      raise exception 'New pricing must start unaccepted' using errcode='23514';
    end if;
  else
    if (new.business_id,new.order_id,new.mode) is distinct from (old.business_id,old.order_id,old.mode) then
      raise exception 'Pricing identity is immutable' using errcode='23514';
    end if;
    if old.accepted_snapshot is not null and new is distinct from old then
      raise exception 'Accepted pricing is immutable' using errcode='23514';
    end if;
    if old.accepted_snapshot is null and new.revision::bigint<>old.revision::bigint+1 then
      raise exception 'Pricing revision conflict' using errcode='23514';
    end if;
  end if;
  if target.auto_price_confirmed and (tg_op='INSERT' or new is distinct from old) then
    raise exception 'Confirmed pricing is immutable' using errcode='23514';
  end if;
  if jsonb_typeof(new.lines)<>'array' or jsonb_array_length(new.lines) not between 1 and 5 then
    raise exception 'Pricing document lines required' using errcode='23514';
  end if;
  for line in select value from jsonb_array_elements(new.lines) loop
    if jsonb_typeof(line)<>'object' or not line ?& array['document_id','print_option_id','copies','options_snapshot']
      or (line-array['document_id','print_option_id','copies','options_snapshot'])<>'{}'::jsonb
      or jsonb_typeof(line->'document_id')<>'string' or line->>'document_id' !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$'
      or jsonb_typeof(line->'print_option_id')<>'string' or line->>'print_option_id' !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$'
      or jsonb_typeof(line->'copies')<>'number' or line->>'copies' !~ '^[1-9][0-9]{0,3}$'
      or (line->>'copies')::integer>1000 or (line->>'copies')::integer>(select max_copies from public.print_shops where business_id=new.business_id)
      or jsonb_typeof(line->'options_snapshot')<>'object' then
      raise exception 'Invalid pricing document line' using errcode='23514';
    end if;
    document_id:=(line->>'document_id')::uuid;
    if document_id=any(seen) or not exists(select 1 from public.print_documents d
      where d.id=document_id and d.business_id=new.business_id and d.order_id=new.order_id) then
      raise exception 'Pricing document does not belong to this order' using errcode='23514';
    end if;
    seen:=array_append(seen,document_id);
    select * into option_row from public.print_options where id=(line->>'print_option_id')::uuid and business_id=new.business_id;
    if not found or line->'options_snapshot' is distinct from option_row.options then
      raise exception 'Pricing option snapshot mismatch' using errcode='23514';
    end if;
  end loop;
  if new.mode='automatic' and exists(select 1 from public.print_documents d where d.business_id=new.business_id
    and d.order_id=new.order_id and not d.id=any(seen)) then
    raise exception 'Automatic pricing requires every document' using errcode='23514';
  end if;
  if new.accepted_snapshot is not null then
    if not new.accepted_snapshot ?& array['schema_version','business_id','tariff_version','currency','lines','total_minor','total_printed_sides','total_physical_sheets']
      or new.accepted_at<target.created_at or new.accepted_at>now()
      or new.accepted_snapshot->'schema_version' is distinct from '1'::jsonb
      or new.accepted_snapshot->>'business_id' is distinct from new.business_id::text
      or new.accepted_snapshot->>'currency' is distinct from 'EUR'
      or jsonb_typeof(new.accepted_snapshot->'total_minor')<>'number'
      or new.accepted_snapshot->>'total_minor' !~ '^(0|[1-9][0-9]{0,15})$'
      or (new.accepted_snapshot->>'total_minor')::numeric>9007199254740991
      or jsonb_typeof(new.accepted_snapshot->'lines')<>'array'
      or jsonb_array_length(new.accepted_snapshot->'lines')<>jsonb_array_length(new.lines) then
      raise exception 'Invalid accepted pricing snapshot' using errcode='23514';
    end if;
    for line in select value from jsonb_array_elements(new.lines) loop
      if not exists(select 1 from jsonb_array_elements(new.accepted_snapshot->'lines') s(value)
        where s.value->>'document_id'=line->>'document_id' and s.value->>'print_option_id'=line->>'print_option_id'
          and s.value->'copies'=line->'copies' and s.value->'options_snapshot'=line->'options_snapshot') then
        raise exception 'Accepted snapshot differs from selected options' using errcode='23514';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
create trigger print_order_pricing_guard before insert or update on go_print_private.order_pricing
  for each row execute function go_print_private.guard_order_pricing();

-- Capacity uses the chosen copies per document. Legacy orders without pricing
-- metadata retain their original single-option copy count; automatic gaps fail closed.
create function go_print_private.document_copies(p_business_id uuid,p_order_id uuid,p_document_id uuid,p_fallback integer)
returns integer language plpgsql stable security invoker set search_path='' as $$
declare pricing go_print_private.order_pricing; mode text; result integer;
begin
  select pricing_mode into strict mode from public.print_orders where business_id=p_business_id and id=p_order_id;
  select * into pricing from go_print_private.order_pricing where business_id=p_business_id and order_id=p_order_id;
  if not found then
    if mode='automatic' then raise exception 'Automatic document pricing missing' using errcode='23514'; end if;
    return p_fallback;
  end if;
  select (value->>'copies')::integer into result from jsonb_array_elements(pricing.lines) where value->>'document_id'=p_document_id::text;
  if result is null then raise exception 'Document pricing missing' using errcode='23514'; end if;
  return result;
end;
$$;

create function go_print_private.guard_auto_price_order() returns trigger
language plpgsql security invoker set search_path='' as $$
declare pricing go_print_private.order_pricing;
begin
  if tg_op='INSERT' and new.auto_price_confirmed then
    raise exception 'New orders cannot have confirmed automatic prices' using errcode='23514';
  end if;
  if tg_op='UPDATE' and old.auto_price_confirmed and
    (not new.auto_price_confirmed or (new.pricing_mode,new.price_minor,new.quote_status,new.customer_approved_at,new.proposed_deadline_at)
      is distinct from (old.pricing_mode,old.price_minor,old.quote_status,old.customer_approved_at,old.proposed_deadline_at)) then
    raise exception 'Confirmed automatic terms are immutable' using errcode='23514';
  end if;
  if new.auto_price_confirmed then
    select * into pricing from go_print_private.order_pricing where business_id=new.business_id and order_id=new.id;
    if not found or new.pricing_mode<>'automatic' or pricing.mode<>'automatic' or pricing.accepted_snapshot is null
      or pricing.accepted_hash is null or pricing.accepted_at is null or new.quote_status<>'agreed'
      or new.customer_approved_at is null or new.price_minor is distinct from (pricing.accepted_snapshot->>'total_minor')::bigint
      or new.currency<>'EUR' then
      raise exception 'Accepted automatic snapshot required' using errcode='23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger print_order_auto_price_guard before insert or update on public.print_orders
  for each row execute function go_print_private.guard_auto_price_order();

create function go_print_private.guard_auto_price_document() returns trigger
language plpgsql security invoker set search_path='' as $$
declare target public.print_orders;
begin
  select * into strict target from public.print_orders where business_id=new.business_id and id=new.order_id for update;
  if target.auto_price_confirmed and not (tg_op='UPDATE' and new.status='deleted'
    and (target.status in ('entregado','rechazado','cancelado') or new.expires_at<=now())
    and (to_jsonb(new)-'status')=(to_jsonb(old)-'status')) then
    raise exception 'Confirmed price documents are immutable' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger print_document_auto_price_guard before insert or update on public.print_documents
  for each row execute function go_print_private.guard_auto_price_document();

-- Preserve the full prior guard and its approval ordering/capacity/expiry rules.
do $$ declare definition text; begin
  select pg_get_functiondef('go_print_private.guard_order()'::regprocedure) into definition;
  if position('sum(page_count::bigint*new.copies)' in definition)=0 then
    raise exception 'Unexpected prior order capacity guard';
  end if;
  definition:=replace(definition,'sum(page_count::bigint*new.copies)',
    'sum(page_count::bigint*go_print_private.document_copies(new.business_id,new.id,id,new.copies))');
  execute definition;
end; $$;

revoke all on function go_print_private.guard_tariff_book(),go_print_private.guard_order_pricing(),
  go_print_private.document_copies(uuid,uuid,uuid,integer),go_print_private.guard_auto_price_order(),
  go_print_private.guard_auto_price_document() from public,anon,authenticated,service_role;
grant execute on function go_print_private.guard_tariff_book(),go_print_private.guard_order_pricing(),
  go_print_private.document_copies(uuid,uuid,uuid,integer),go_print_private.guard_auto_price_order(),
  go_print_private.guard_auto_price_document() to go_print_backend;
commit;
