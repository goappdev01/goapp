-- Prepared locally; no production application is authorised.
begin;
create index print_orders_personal_history_idx on public.print_orders
  (customer_id,created_at desc,id) where customer_kind='authenticated';

-- Narrow cross-business read: never changes the tenant policies or returns
-- original objects, credentials, email, pickup secrets or another user's data.
create function go_print_private.personal_history(p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; caller uuid := auth.uid();
begin
  if caller is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if p_offset<0 or p_offset>100000 then raise exception 'Invalid offset' using errcode='22023'; end if;
  select coalesce(jsonb_agg(row_data order by history,created_at desc,id), '[]'::jsonb) into result
  from (
    select o.id,o.created_at,o.status in ('entregado','cancelado','rechazado') as history,
      jsonb_build_object('id',o.id,'business_id',o.business_id,'slug',s.slug,'shop_name',b.name,'timezone',s.timezone,
        'order',jsonb_build_object('id',o.id,'business_id',o.business_id,'created_at',o.created_at,
          'status',o.status,'fulfilment_mode',o.fulfilment_mode,'copies',o.copies,'options_snapshot',o.options_snapshot,
          'requested_deadline_at',o.requested_deadline_at,'confirmed_deadline_at',o.confirmed_deadline_at,
          'price_minor',o.price_minor,'currency',o.currency),
        'configuration',p.accepted_snapshot,
        'documents',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'original_name',d.original_name,
          'status',case when d.expires_at<=now() and d.status<>'deleted' then 'expired' else d.status::text end,
          'retained',d.status='validated' and d.expires_at>now() and exists(
            select 1 from go_print_private.file_objects f where f.document_id=d.id and f.business_id=d.business_id and f.status='stored')) order by d.id)
          from public.print_documents d where d.business_id=o.business_id and d.order_id=o.id),'[]'::jsonb)) as row_data
    from public.print_orders o join public.print_shops s on s.business_id=o.business_id
      join public.businesses b on b.id=o.business_id
      left join go_print_private.order_pricing p on p.business_id=o.business_id and p.order_id=o.id
    where o.customer_kind='authenticated' and o.customer_id=caller
    order by history,o.created_at desc,o.id limit 51 offset p_offset
  ) owned;
  return jsonb_build_object('orders',case when jsonb_array_length(result)>50 then result-50 else result end,
    'next_offset',case when jsonb_array_length(result)>50 then p_offset+50 else null end);
end;
$$;
revoke all on function go_print_private.personal_history(integer) from public,anon,authenticated,service_role;
grant execute on function go_print_private.personal_history(integer) to go_print_backend;

-- Company verification is the existing GO rule. Email verification alone does
-- not turn a pending company into a verified company or a global administrator.
create function go_print_private.enroll_shop(p_business uuid,p_slug text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare shop public.print_shops; zone text;
begin
  if not coalesce(go_print_private.can_manage(p_business),false) then
    raise exception 'Access denied' using errcode='42501';
  end if;
  if p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(p_slug)>80 then
    raise exception 'Invalid slug' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business::text,5));
  select * into shop from public.print_shops where business_id=p_business;
  if not found then
    select timezone into strict zone from public.businesses where id=p_business;
    insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies)
      values(p_business,p_slug,true,zone,0,7,1000) returning * into shop;
  end if;
  return jsonb_build_object('business_id',shop.business_id,'slug',shop.slug);
end;
$$;
revoke all on function go_print_private.enroll_shop(uuid,text) from public,anon,authenticated,service_role;
grant execute on function go_print_private.enroll_shop(uuid,text) to go_print_backend;
commit;
