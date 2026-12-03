begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
do $preflight$ begin
 if md5(pg_catalog.pg_get_functiondef('go_catalog_private.create_booking(uuid,uuid[],uuid[],timestamptz,uuid,text,jsonb,jsonb,timestamptz,text,uuid)'::regprocedure)) <> '99eb7890b2d37138d2ac79dd0fd99cea' then
  raise exception 'Canonical booking engine changed after recovery snapshot; abort';
 end if;
 if to_regclass('go_catalog_private.editor_structures') is not null then raise exception 'Editor schema already exists; reconcile migration history'; end if;
end $preflight$;
-- Central activation authorized by the owner on 2026-12-03; preflight snapshot verified.
-- Canonical items stay in services / owner documents. This schema stores relationships and recovery history.
create schema if not exists go_catalog_private;
-- Protect only the new explicit private flag, including writes from older catalogue clients.
-- Existing public read and quote/booking guards require active=true. No RLS policy is changed.
create function go_catalog_private.editor_private_guard() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.ui_metadata->>'catalogEditorPrivate'='true' then
    new.active:=false;new.ui_metadata:=jsonb_set(new.ui_metadata,'{visible}','false'::jsonb);
  end if;
  return new;
end $$;

-- Evaluate only facts resolved by the canonical booking request and this business.
-- A missing fact never widens an offer; unsupported resource classes are rejected at save time.
create function go_catalog_private.editor_rule_pass(p_business uuid,p_rules jsonb,p_start timestamptz,p_staff uuid,
  p_party integer,p_duration integer,p_channel text,p_quantity integer default 1) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare tz text; local_start timestamp; local_date date; local_weekday integer; local_end timestamp; ids jsonb;
begin
  if p_rules is null or p_rules='{}'::jsonb then return true;end if;
  if p_start is null or not pg_catalog.isfinite(p_start) then return false;end if;
  select timezone into tz from public.businesses where id=p_business;
  if tz is null then return false;end if;
  local_start:=p_start at time zone tz;local_date:=local_start::date;local_weekday:=extract(dow from local_start)::integer;
  if p_rules ? 'weekdays' and not (p_rules->'weekdays' @> to_jsonb(local_weekday)) then return false;end if;
  if p_rules ? 'dateRanges' and not exists(select 1 from jsonb_array_elements(p_rules->'dateRanges') r
    where local_date between (r->>'from')::date and (r->>'to')::date) then return false;end if;
  if p_rules ? 'establishmentIds' and not (p_rules->'establishmentIds' @> to_jsonb(p_business::text)) then return false;end if;
  if p_rules ? 'channels' and (p_channel is null or not (p_rules->'channels' @> to_jsonb(p_channel))) then return false;end if;
  if p_rules ? 'staffIds' and (p_staff is null or not (p_rules->'staffIds' @> to_jsonb(p_staff::text))) then return false;end if;
  if p_rules ? 'maxQuantity' and (p_quantity is null or p_quantity>(p_rules->>'maxQuantity')::integer) then return false;end if;
  if p_rules ? 'maxPartySize' and (p_party is null or p_party<1 or p_party>(p_rules->>'maxPartySize')::integer) then return false;end if;
  if p_rules ? 'maxDurationMinutes' and (p_duration is null or p_duration<1 or p_duration>(p_rules->>'maxDurationMinutes')::integer) then return false;end if;
  if p_rules ? 'availabilityWindowIds' then
    if p_duration is null or p_duration<1 then return false;end if;
    local_end:=local_start+(p_duration*interval '1 minute');ids:=p_rules->'availabilityWindowIds';
    if not exists(select 1 from public.availability a where a.id::text in(select value#>>'{}' from jsonb_array_elements(ids))
      and a.business_id=p_business and a.active and a.weekday=local_weekday
      and (a.staff_id is null or a.staff_id=p_staff) and local_start::time>=a.start_time and local_end::time<=a.end_time) then return false;end if;
  end if;
  return true;
end $$;

-- Apply offer selection, inheritance, and per-placement price without creating a second catalogue.
-- With no editor structure, return the established canonical quote unchanged.
create function go_catalog_private.editor_quote(p_business uuid,p_roots uuid[],p_selected uuid[],p_offer_ids text[],
  p_start timestamptz default null,p_staff uuid default null,p_party integer default null,p_channel text default 'service',
  p_duration integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q jsonb:=go_catalog_private.quote(p_business,p_roots,p_selected); graph jsonb; rev bigint; owner uuid;
  line jsonb; lines jsonb:='[]'; member jsonb; candidate jsonb; subgroup jsonb; grp jsonb; offer jsonb; candidates jsonb;
  choices jsonb:='[]';conditions jsonb:='[]';selected_ids text[]:='{}';valid_ids text[]:='{}';
  item_id text;member_id text;chosen_id text;candidate_count integer;selected_count integer;line_price numeric;
  unresolved boolean:=false;has_offers boolean:=false;missing jsonb;
begin
  perform go_catalog_private.readable(p_business);
  if p_offer_ids is null or cardinality(p_offer_ids)>64 or array_position(p_offer_ids,null) is not null
    or cardinality(p_offer_ids)<>(select count(distinct value) from unnest(p_offer_ids) value) then
    raise exception using errcode='PT422',message='CATALOG_OFFER_SELECTION_INVALID';end if;
  select s.owner_id,s.graph,s.revision into owner,graph,rev from public.businesses b
    join go_catalog_private.editor_structures s on s.scope_key='business:'||p_business::text and s.owner_id=b.owner_id where b.id=p_business;
  if not found or graph is null then
    if cardinality(p_offer_ids)>0 then raise exception using errcode='PT409',message='CATALOG_OFFER_STALE';end if;
    return q;
  end if;
  if p_channel not in ('onsite','pickup','delivery','booking','service') then raise exception using errcode='PT422',message='CATALOG_OFFER_CONTEXT_INVALID';end if;
  missing:=coalesce(q->'missingRequired','[]'::jsonb);
  for line in select value from jsonb_array_elements(q->'lines') loop
    item_id:=line->>'itemId';candidate_count:=0;selected_count:=0;chosen_id:=null;offer:=null;candidates:='[]'::jsonb;line_price:=(line->>'unitPrice')::numeric;
    for member in select m.value from jsonb_array_elements(graph->'memberships') m(value)
      join jsonb_array_elements(graph->'subgroups') s(value) on s.value->>'id'=m.value->>'subgroupId'
      join jsonb_array_elements(graph->'groups') g(value) on g.value->>'id'=s.value->>'groupId'
      where m.value->>'itemId'=item_id and m.value->>'archived'='false' and s.value->>'archived'='false' and g.value->>'archived'='false'
      order by (m.value->>'order')::integer,m.value->>'id' loop
      candidate_count:=candidate_count+1;member_id:=member->>'id';valid_ids:=array_append(valid_ids,member_id);
      select value into subgroup from jsonb_array_elements(graph->'subgroups') where value->>'id'=member->>'subgroupId';
      select value into grp from jsonb_array_elements(graph->'groups') where value->>'id'=subgroup->>'groupId';
      if member_id=any(p_offer_ids) then selected_count:=selected_count+1;chosen_id:=member_id;offer:=member;end if;
      line_price:=coalesce((member->'priceOverride'->>'amountCents')::numeric/100,(line->>'unitPrice')::numeric);
      candidates:=candidates||jsonb_build_array(jsonb_build_object('membershipId',member_id,'itemId',item_id,'groupName',grp->>'name',
        'subgroupName',subgroup->>'name','price',line_price,'currency',coalesce(member->'priceOverride'->>'currency',line->>'currency')));
    end loop;
    has_offers:=has_offers or candidate_count>0;
    for candidate in select value from jsonb_array_elements(candidates) loop
      choices:=choices||jsonb_build_array(candidate||jsonb_build_object('selected',candidate->>'membershipId'=any(p_offer_ids) or candidate_count=1));
    end loop;
    if selected_count>1 then raise exception using errcode='PT422',message='CATALOG_OFFER_SELECTION_INVALID';end if;
    if candidate_count>1 and selected_count=0 then unresolved:=true;missing:=missing||jsonb_build_array(item_id);
      line:=line||jsonb_build_object('editorOfferSelectionRequired',true);
    elsif candidate_count>0 then
      if candidate_count=1 then
        select m.value into offer from jsonb_array_elements(graph->'memberships') m(value) where m.value->>'itemId'=item_id and m.value->>'archived'='false'
          and exists(select 1 from jsonb_array_elements(graph->'subgroups') s(value) join jsonb_array_elements(graph->'groups') g(value) on g.value->>'id'=s.value->>'groupId'
            where s.value->>'id'=m.value->>'subgroupId' and s.value->>'archived'='false' and g.value->>'archived'='false') limit 1;
        chosen_id:=offer->>'id';
      end if;
      select s.value into subgroup from jsonb_array_elements(graph->'subgroups') s(value) where s.value->>'id'=offer->>'subgroupId';
      select g.value into grp from jsonb_array_elements(graph->'groups') g(value) where g.value->>'id'=subgroup->>'groupId';
      if p_start is not null and (not go_catalog_private.editor_rule_pass(p_business,coalesce(grp->'restrictions','{}'::jsonb),p_start,p_staff,p_party,
          coalesce(p_duration,(select sum((x->>'durationMinutes')::integer)::integer from jsonb_array_elements(q->'lines') x where x->>'kind'='service')),p_channel,1)
        or not go_catalog_private.editor_rule_pass(p_business,coalesce(subgroup->'restrictions','{}'::jsonb),p_start,p_staff,p_party,
          coalesce(p_duration,(select sum((x->>'durationMinutes')::integer)::integer from jsonb_array_elements(q->'lines') x where x->>'kind'='service')),p_channel,1)
        or not go_catalog_private.editor_rule_pass(p_business,coalesce(offer->'restrictions','{}'::jsonb),p_start,p_staff,p_party,
          coalesce(p_duration,(select sum((x->>'durationMinutes')::integer)::integer from jsonb_array_elements(q->'lines') x where x->>'kind'='service')),p_channel,1)) then
        raise exception using errcode='PT422',message='CATALOG_OFFER_RESTRICTED';end if;
      line_price:=coalesce((offer->'priceOverride'->>'amountCents')::numeric/100,(line->>'unitPrice')::numeric);
      line:=line||jsonb_build_object('unitPrice',line_price,'charge',case when line->>'included'='true' then 0 else line_price end,
        'editorOfferMembershipId',chosen_id);
      selected_ids:=array_append(selected_ids,chosen_id);
      conditions:=conditions||jsonb_build_array(jsonb_build_object('membershipId',chosen_id,'itemId',item_id,'groupId',grp->>'id','subgroupId',subgroup->>'id',
        'groupRestrictions',coalesce(grp->'restrictions','{}'::jsonb),'subgroupRestrictions',coalesce(subgroup->'restrictions','{}'::jsonb),
        'membershipRestrictions',coalesce(offer->'restrictions','{}'::jsonb),'priceOverride',offer->'priceOverride'));
    end if;
    lines:=lines||jsonb_build_array(line);
  end loop;
  if exists(select 1 from unnest(p_offer_ids) requested where not requested=any(valid_ids)) then
    raise exception using errcode='PT409',message='CATALOG_OFFER_STALE';end if;
  if rev is null and cardinality(p_offer_ids)>0 then raise exception using errcode='PT409',message='CATALOG_OFFER_STALE';end if;
  -- Keep legacy booking payloads byte-compatible for items with no active offer membership.
  if not has_offers then return q;end if;
  select coalesce(sum(case when l->>'included'='true' then 0 else (l->>'charge')::numeric end),0) into line_price from jsonb_array_elements(lines) l;
  q:=(q-array['lines','totalPrice','missingRequired','ready'])||jsonb_build_object('lines',lines,'totalPrice',line_price,
    'missingRequired',missing,'ready',coalesce((q->>'ready')::boolean,true) and not unresolved,'editorOfferMembershipIds',selected_ids,
    'editorStructureRevision',rev,'offerChoices',choices,'editorOfferConditions',conditions);
  return q;
end $$;

create function go_catalog_private.editor_discount_quote(p_business uuid,p_roots uuid[],p_selected uuid[],p_offer_ids text[],
  p_start timestamptz,p_staff uuid default null,p_party integer default null,p_channel text default 'booking',p_duration integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q jsonb;
begin
  q:=go_catalog_private.editor_quote(p_business,p_roots,p_selected,p_offer_ids,p_start,p_staff,p_party,p_channel,p_duration);
  -- Promotions are optional. Never install a second pricing engine as an editor prerequisite.
  if to_regprocedure('go_booking_discounts_private.price(uuid,jsonb,timestamptz)') is not null then
    execute 'select go_booking_discounts_private.price($1,$2,$3)' into q using p_business,q,p_start;
  end if;
  return q;
end $$;

create function go_catalog_private.editor_discount_prices(p_business uuid,p_roots uuid[],p_selected uuid[],p_offer_ids text[],p_starts timestamptz[],
  p_staff uuid default null,p_party integer default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb:='{}'::jsonb; slot timestamptz; q jsonb; reason text; key text;
begin
  if p_starts is null or cardinality(p_starts) not between 1 and 112 or exists(select 1 from unnest(p_starts) s where s is null or not pg_catalog.isfinite(s)) then
    raise exception using errcode='PT422',message='BOOKING_DISCOUNT_INVALID';end if;
  for slot in select distinct value from unnest(p_starts) value loop
    key:=to_char(slot at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"');
    begin
      q:=go_catalog_private.editor_discount_quote(p_business,p_roots,p_selected,p_offer_ids,slot,p_staff,p_party,'booking',null);
      result:=result||jsonb_build_object(key,jsonb_build_object('totalPrice',q->'totalPrice','discountTotal',coalesce(q->'discountTotal','0'::jsonb),'available',coalesce(q->'ready','true'::jsonb)='true'::jsonb));
    exception when sqlstate 'PT422' then
      get stacked diagnostics reason=message_text;
      if reason not in ('CATALOG_OFFER_RESTRICTED','CATALOG_OFFER_SELECTION_REQUIRED') then raise;end if;
      result:=result||jsonb_build_object(key,jsonb_build_object('totalPrice',null,'discountTotal',0,'available',false));
    end;
  end loop;
  return result;
end $$;

create function public.go_catalog_editor_quote(p_business_id uuid,p_root_ids uuid[],p_selected_ids uuid[],p_offer_membership_ids text[] default '{}') returns jsonb
language sql security invoker set search_path='' as $$
  select go_catalog_private.editor_quote(p_business_id,p_root_ids,p_selected_ids,p_offer_membership_ids,null,null,null,'service',null)
$$;
create function public.go_catalog_editor_discount_quote(p_business_id uuid,p_root_ids uuid[],p_selected_ids uuid[],p_offer_membership_ids text[],
  p_starts_at timestamptz,p_staff_id uuid default null,p_party_size integer default null) returns jsonb
language sql security invoker set search_path='' as $$
  select go_catalog_private.editor_discount_quote(p_business_id,p_root_ids,p_selected_ids,p_offer_membership_ids,p_starts_at,p_staff_id,p_party_size,'booking',null)
$$;
create function public.go_catalog_editor_discount_prices(p_business_id uuid,p_root_ids uuid[],p_selected_ids uuid[],p_offer_membership_ids text[],
  p_starts_at timestamptz[],p_staff_id uuid default null,p_party_size integer default null) returns jsonb
language sql security invoker set search_path='' as $$
  select go_catalog_private.editor_discount_prices(p_business_id,p_root_ids,p_selected_ids,p_offer_membership_ids,p_starts_at,p_staff_id,p_party_size)
$$;

-- The canonical booking transaction must quote the same selected offer under its locks.
-- A mismatch aborts; neither client input nor an older quote can authorize a different price.
do $$
declare definition text; original text; candidate text; replacement text; matches integer:=0;
begin
  definition:=pg_catalog.pg_get_functiondef('go_catalog_private.create_booking(uuid,uuid[],uuid[],timestamptz,uuid,text,jsonb,jsonb,timestamptz,text,uuid)'::regprocedure);
  foreach candidate in array array['q:=go_catalog_private.quote(p_business,p_roots,p_selected);','q:=go_booking_discounts_private.quote(p_business,p_roots,p_selected,p_start);'] loop
    if (length(definition)-length(replace(definition,candidate,'')))=length(candidate) then original:=candidate;matches:=matches+1;end if;
  end loop;
  if matches<>1 then
    raise exception 'Unexpected catalogue booking implementation; offer integration was not applied';
  end if;
  replacement:='q:=go_catalog_private.editor_discount_quote(p_business,p_roots,p_selected,coalesce(array(select jsonb_array_elements_text(coalesce(p_expected_quote->''editorOfferMembershipIds'',''[]''::jsonb))),''{}''::text[]),p_start,p_staff,nullif(current_setting(''go.restaurant_party_size'',true),'''')::integer,''booking'',case when p_expected_end is not null then ceil(extract(epoch from (p_expected_end-p_start))/60)::integer else null end);' ||
    'if not coalesce((q->>''ready'')::boolean,true) then raise exception using errcode=''PT422'',message=''CATALOG_OFFER_SELECTION_REQUIRED'';end if;';
  execute replace(definition,original,replacement);
end $$;

-- Preserve accepted catalogue receipts. A reschedule rechecks the same selected offer
-- against current canonical rules/prices and requires a reviewed quote if the offer changed.
create function go_catalog_private.editor_booking_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare expected jsonb; target timestamptz:=new.starts_at;
  offers text[]; duration integer; party integer;
begin
 -- Other bookings and the optional promotions guard retain their installed behavior.
 offers:=coalesce(array(select jsonb_array_elements_text(coalesce(new.catalog_snapshot->'editorOfferMembershipIds','[]'::jsonb))), '{}'::text[]);
 if cardinality(offers)=0 then return new;end if;
 if tg_op='UPDATE' and new.starts_at is not distinct from old.starts_at then
  if new.change_proposal is distinct from old.change_proposal and new.change_proposal is not null then
   target:=(new.change_proposal->>'startsAt')::timestamptz;if target is null then return new;end if;
  elsif new.staff_id is not distinct from old.staff_id and new.ends_at is not distinct from old.ends_at and new.party_size is not distinct from old.party_size then return new;
  end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||new.business_id::text,0));
  duration:=greatest(1,ceil(extract(epoch from(coalesce(new.ends_at,new.starts_at)-new.starts_at))/60)::integer);party:=new.party_size;
   expected:=go_catalog_private.editor_discount_quote(new.business_id,
     array(select jsonb_array_elements_text(coalesce(new.catalog_snapshot->'rootIds','[]'::jsonb)))::uuid[],
     array(select jsonb_array_elements_text(coalesce(new.catalog_snapshot->'selectedAssociationIds','[]'::jsonb)))::uuid[],offers,
     target,new.staff_id,party,'booking',duration);
  if tg_op='INSERT' and expected is distinct from new.catalog_snapshot then
   raise exception using errcode='PT409',message='CATALOG_OFFER_QUOTE_REQUIRED';
  elsif tg_op='UPDATE' and (expected->'editorOfferConditions' is distinct from old.catalog_snapshot->'editorOfferConditions'
     or expected->'totalPrice' is distinct from old.catalog_snapshot->'totalPrice'
      or expected->'editorOfferMembershipIds' is distinct from old.catalog_snapshot->'editorOfferMembershipIds') then
    raise exception using errcode='PT409',message='CATALOG_OFFER_RESCHEDULE_REVIEW_REQUIRED';end if;
 return new;
end $$;
create trigger zz_catalog_editor_offer_guard before insert or update on public.bookings
 for each row execute function go_catalog_private.editor_booking_guard();
revoke all on function go_catalog_private.editor_booking_guard() from public,anon,authenticated;

create trigger go_catalog_editor_private_guard before insert or update on public.services
  for each row execute function go_catalog_private.editor_private_guard();
revoke all on function go_catalog_private.editor_private_guard() from public,anon,authenticated;
create table go_catalog_private.editor_structures (
  scope_key text primary key, owner_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check (revision > 0), graph jsonb not null,
  updated_at timestamptz not null default now()
);
create table go_catalog_private.editor_revisions (
  scope_key text not null references go_catalog_private.editor_structures(scope_key) on delete cascade,
  revision bigint not null, graph jsonb not null, item_changes jsonb not null, actor uuid not null, created_at timestamptz not null default now(),
  primary key(scope_key,revision)
);
create table go_catalog_private.editor_requests (
  scope_key text not null references go_catalog_private.editor_structures(scope_key) on delete cascade, request_id uuid not null,
  command_hash text not null check(length(command_hash)=64), revision bigint not null,
  created_at timestamptz not null default now(),
  primary key(scope_key,request_id)
);
alter table go_catalog_private.editor_structures enable row level security;
alter table go_catalog_private.editor_revisions enable row level security;
alter table go_catalog_private.editor_requests enable row level security;
revoke all on go_catalog_private.editor_structures, go_catalog_private.editor_revisions, go_catalog_private.editor_requests from public, anon, authenticated;

-- Definer is deliberately closed to direct calls. Every public entry rechecks current identity and ownership.
create function go_catalog_private.editor_scope(p_scope jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); k text; b uuid; blocked boolean;
begin
  if u is null then raise exception 'CATALOG_AUTH_REQUIRED' using errcode='42501'; end if;
  if jsonb_typeof(p_scope) is distinct from 'object' then raise exception 'CATALOG_SCOPE_INVALID' using errcode='22023';end if;
  if p_scope->>'kind' = 'business' then
    b := (p_scope->>'businessId')::uuid;
    if p_scope->>'businessId' is distinct from b::text or (select count(*) from jsonb_object_keys(p_scope))<>2 then
      raise exception 'CATALOG_SCOPE_INVALID' using errcode='22023';end if;
    if not exists(select 1 from public.businesses where id=b and owner_id=u and verified) then
      raise exception 'CATALOG_SCOPE_DENIED' using errcode='42501'; end if;
    if to_regclass('public.business_trial_requests') is not null then
      execute 'select exists(select 1 from public.business_trial_requests where business_id=$1 and (status<>''approved'' or trial_ends_at is null or trial_ends_at<=now()))' into blocked using b;
      if blocked then raise exception 'CATALOG_SCOPE_DENIED' using errcode='42501';end if;
    end if;
    k := 'business:'||b;
  elsif p_scope->>'kind' = 'owner-document' then
    if (select count(*) from jsonb_object_keys(p_scope))<>4 then raise exception 'CATALOG_SCOPE_INVALID' using errcode='22023';end if;
    if p_scope->>'ownerUserId' is distinct from u::text or not exists(select 1 from public.admin_memberships where user_id=u and active and level='owner')
      or p_scope->>'documentKey' !~ '^(legacy|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
      or p_scope->>'businessId' is distinct from ('demo_business_'||u::text||(case when p_scope->>'documentKey'='legacy' then '' else '_'||(p_scope->>'documentKey') end))
      or not exists(select 1 from public.go_owner_business_documents where owner_id=u and document_key=p_scope->>'documentKey') then
      raise exception 'CATALOG_SCOPE_DENIED' using errcode='42501'; end if;
    k := 'owner:'||u||':'||(p_scope->>'documentKey');
  else raise exception 'CATALOG_SCOPE_INVALID' using errcode='22023'; end if;
  return k;
end $$;

create function go_catalog_private.editor_legacy_id(b text, n text) returns text
language sql immutable set search_path='' as $$
  select b||'_service_'||coalesce(string_agg(to_hex(ascii(substr(lower(trim(normalize(n,NFKC))),i,1))),'_' order by i),'')
  from generate_series(1,length(lower(trim(normalize(n,NFKC))))) i
$$;

-- Same IDs and fields as the existing catalogues; no mirrored item rows are stored.
create function go_catalog_private.editor_items(p_scope jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; cfg jsonb; b text:=p_scope->>'businessId';
begin
  if p_scope->>'kind'='business' then
    select coalesce(jsonb_agg(jsonb_build_object('id',s.id::text,'kind',coalesce(s.ui_metadata->>'catalogKind','service'),
      'name',s.name,'description',coalesce(s.ui_metadata->>'description',s.description,''),'price',s.price,'currency',coalesce(s.currency,'EUR'),
      'duration',s.duration_minutes,'active',s.active,'private',coalesce((s.ui_metadata->>'catalogEditorPrivate')::boolean,false),'photos',coalesce(s.ui_metadata->'photoUris',case when coalesce(s.ui_metadata->>'photoUri','none') <> 'none' then jsonb_build_array(s.ui_metadata->>'photoUri') else '[]'::jsonb end)) order by s.id),'[]'::jsonb)
      into result from public.services s where s.business_id=b::uuid;
  else
    select payload->'config' into cfg from public.go_owner_business_documents where owner_id=auth.uid() and document_key=p_scope->>'documentKey';
    select coalesce(jsonb_agg(item order by item->>'id'),'[]'::jsonb) into result from (
      select jsonb_build_object('id',coalesce(s->>'catalogId',go_catalog_private.editor_legacy_id(b,s->>'name')),'kind','service',
        'name',s->>'name','description',coalesce(s->>'description',''),'price',(s->>'price')::numeric,'currency','EUR',
        'duration',(s->>'duration')::integer,'active',true,'private',true,'photos',coalesce(s->'photoUris',case when coalesce(s->>'photoUri','none')<>'none' then jsonb_build_array(s->>'photoUri') else '[]'::jsonb end)) item
      from jsonb_array_elements(coalesce(cfg->'services','[]'::jsonb)) s where coalesce(s->>'name','')<>''
      union all
      select jsonb_build_object('id',s->>'id','kind','product','name',s->>'title','description',coalesce(s->>'description',''),
        'price',(s->>'price')::numeric,'currency',coalesce(s->>'currency','EUR'),'duration',0,'active',coalesce((s->>'active')::boolean,true),'private',true,
        'photos',coalesce(s->'photoUris',case when coalesce(s->>'photoUri','none')<>'none' then jsonb_build_array(s->>'photoUri') else '[]'::jsonb end))
      from jsonb_array_elements(coalesce(cfg->'catalogProducts','[]'::jsonb)) s
    ) q;
  end if;
  return result;
end $$;

-- Preserve IDs, timing/resources and name-based legacy staff assignments in the common wizard.
create function go_catalog_private.editor_service_config(cfg jsonb,b text,i jsonb,old jsonb,p_capacity integer default 1) returns jsonb
language plpgsql immutable set search_path='' as $$
declare arr jsonb:='[]';s jsonb;matched boolean:=false;new_id text:=i->>'id';
begin
  if cfg is null then raise exception 'CATALOG_CONFIG_REQUIRED' using errcode='22023';end if;
  for s in select value from jsonb_array_elements(coalesce(cfg->'services','[]'::jsonb)) loop
    if s->>'catalogId'=new_id or (s->>'catalogId' is null and
      (go_catalog_private.editor_legacy_id(b,s->>'name')=new_id or old is not null and s->>'name'=old->>'name')) then
      if matched then raise exception 'CATALOG_LEGACY_ID_AMBIGUOUS' using errcode='22023';end if;matched:=true;
      if old->'duration'<>i->'duration' and s->'timing' is not null then
        if s->'timing'->>'mode' is distinct from 'simple' or jsonb_array_length(coalesce(s->'timing'->'phases','[]'::jsonb))<>1 or s->'timing' ? 'professionalTimings' then
          raise exception 'CATALOG_USE_TIMING_EDITOR' using errcode='22023';end if;
        s:=jsonb_set(s,'{timing,phases,0,durationMinutes}',i->'duration');
      end if;
      s:=s||jsonb_build_object('catalogId',new_id,'name',i->>'name','price',i->'price','duration',i->'duration','description',i->>'description',
        'photoUris',i->'photos','photoUri',coalesce(i->'photos'->>0,'none'));
    end if;arr:=arr||jsonb_build_array(s);
  end loop;
  if not matched then arr:=arr||jsonb_build_array(jsonb_build_object('catalogId',new_id,'name',i->>'name','price',i->'price','duration',i->'duration',
    'capacity',p_capacity,'description',i->>'description','photoUris',i->'photos','photoUri',coalesce(i->'photos'->>0,'none')));end if;
  cfg:=jsonb_set(cfg,'{services}',arr);
  if old is not null and old->>'name'<>i->>'name' then
    select coalesce(jsonb_agg(case when p ? 'staffServices' then jsonb_set(p,'{staffServices}',
      (select coalesce(jsonb_agg((select coalesce(jsonb_agg(case when n.value#>>'{}'=old->>'name' then to_jsonb(i->>'name') else n.value end),'[]'::jsonb)
      from jsonb_array_elements(assignments.value) as n(value))),'[]'::jsonb) from jsonb_array_elements(p->'staffServices') as assignments(value))) else p end),'[]'::jsonb)
      into arr from jsonb_array_elements(coalesce(cfg->'plantillaItems','[]'::jsonb)) p;
    cfg:=jsonb_set(cfg,'{plantillaItems}',arr);
  end if;
  return cfg;
end $$;

create function public.go_catalog_editor_read(p_scope jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare k text:=go_catalog_private.editor_scope(p_scope); items jsonb; graph jsonb; cfg jsonb; layout jsonb:='[]'; i jsonb; raw jsonb; sources jsonb; source jsonb; group_order bigint; refs jsonb:='{"staff":[],"availabilityWindows":[]}'::jsonb;
begin
  items:=go_catalog_private.editor_items(p_scope);
  select s.graph into graph from go_catalog_private.editor_structures s where s.scope_key=k and owner_id=auth.uid();
  if p_scope->>'kind'='owner-document' then
    select payload->'config' into cfg from public.go_owner_business_documents where owner_id=auth.uid() and document_key=p_scope->>'documentKey';
  else select coalesce(b.ui_metadata,'{}'::jsonb)||coalesce(bs.payload,'{}'::jsonb) into cfg from public.businesses b left join public.business_settings bs on bs.business_id=b.id where b.id=(p_scope->>'businessId')::uuid; end if;
  if p_scope->>'kind'='business' then
    select jsonb_build_object(
      'staff',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.display_name) order by s.display_name,s.id)
        from public.staff s where s.business_id=(p_scope->>'businessId')::uuid and s.active),'[]'::jsonb),
      'availabilityWindows',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'weekday',a.weekday,'startTime',a.start_time::text,'endTime',a.end_time::text,'staffId',a.staff_id) order by a.weekday,a.start_time,a.id)
        from public.availability a where a.business_id=(p_scope->>'businessId')::uuid and a.active),'[]'::jsonb)) into refs;
  end if;
  for i in select value from jsonb_array_elements(items) loop
    sources:='[]';raw:='{}';
    if p_scope->>'kind'='business' then
      select ui_metadata into raw from public.services where id=(i->>'id')::uuid and business_id=(p_scope->>'businessId')::uuid;
      if to_regclass('go_catalog_private.associations') is not null then
        execute 'select coalesce(jsonb_agg(to_jsonb(source_id::text) order by source_id),''[]''::jsonb) from go_catalog_private.associations where business_id=$1 and target_id=$2 and active and mode=''optional'''
          into sources using (p_scope->>'businessId')::uuid,(i->>'id')::uuid;
      end if;
    else
      select p.value->'catalogMetadata' into raw from jsonb_array_elements(coalesce(cfg->'catalogProducts','[]'::jsonb)) p where p.value->>'id'=i->>'id';
      select coalesce(jsonb_agg(e.value->'source_id' order by e.value->>'source_id'),'[]'::jsonb) into sources
        from jsonb_array_elements(coalesce(cfg->'catalogAssociations','[]'::jsonb)) e where e.value->>'target_id'=i->>'id' and e.value->>'active'='true' and e.value->>'mode'='optional';
    end if;
    if i->>'kind'='service' then sources:=jsonb_build_array(i->>'id');end if;
    if jsonb_array_length(sources)=0 then sources:='[null]';end if;
    for source in select value from jsonb_array_elements(sources) loop
      if source<>'null'::jsonb and not exists(select 1 from jsonb_array_elements(items) r where r.value->>'id'=source#>>'{}' and r.value->>'kind'='service') then continue;end if;
      select p.ordinality into group_order from jsonb_array_elements(coalesce(cfg->'services','[]'::jsonb)) with ordinality as p(value,ordinality)
        where p.value->>'catalogId'=source#>>'{}' or p.value->>'catalogId' is null and
        (go_catalog_private.editor_legacy_id(p_scope->>'businessId',p.value->>'name')=source#>>'{}'
          or exists(select 1 from jsonb_array_elements(items) c where c.value->>'id'=source#>>'{}' and c.value->>'name'=p.value->>'name')) limit 1;
      layout:=layout||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('itemId',i->>'id','sourceServiceId',source,'category',coalesce(raw->>'category',''),
        'groupOrder',group_order,'categoryOrder',case when jsonb_typeof(raw->'menuSectionOrder')='number' then raw->'menuSectionOrder' else null end,
        'itemOrder',case when jsonb_typeof(raw->'menuItemOrder')='number' then raw->'menuItemOrder' else null end)));
    end loop;
  end loop;
  return jsonb_build_object('scope',p_scope,'graph',graph,'items',items,'catalogToken',md5(items::text),'initialLayout',layout,'ruleReferences',refs,
    'activity',jsonb_build_object('sector',coalesce(cfg->>'sectorId',''),'activity',coalesce(cfg->>'subId','')),
    'capabilities',jsonb_build_object('edit',true,'operationalRules',p_scope->>'kind'='business'));
end $$;

-- Validate rule references against the same business's existing registries.
-- Resources without a resolver in the reservation engine remain explicitly unsupported.
create function go_catalog_private.editor_validate_rules(p_business uuid,p_rules jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare k text; v jsonb; x text;
begin
  if jsonb_typeof(coalesce(p_rules,'{}'::jsonb)) is distinct from 'object'
    or exists(select 1 from jsonb_object_keys(coalesce(p_rules,'{}'::jsonb)) key where key not in
      ('weekdays','dateRanges','availabilityWindowIds','establishmentIds','staffIds','channels','maxQuantity','maxPartySize','maxDurationMinutes')) then
    raise exception 'CATALOG_RULE_INVALID' using errcode='22023';end if;
  if coalesce(p_rules,'{}'::jsonb) ?| array['zoneIds','spaceIds','teamIds','deliveryAreaIds'] then
    raise exception 'CATALOG_RULE_REFERENCE_UNSUPPORTED' using errcode='22023';end if;
  if p_rules ? 'weekdays' then
    if jsonb_typeof(p_rules->'weekdays')<>'array' or jsonb_array_length(p_rules->'weekdays')>7
      or exists(select 1 from jsonb_array_elements(p_rules->'weekdays') a where jsonb_typeof(a)<>'number' or (a#>>'{}')!~'^[0-6]$')
      or (select count(*) from jsonb_array_elements(p_rules->'weekdays'))<>(select count(distinct value#>>'{}') from jsonb_array_elements(p_rules->'weekdays')) then
      raise exception 'CATALOG_RULE_INVALID' using errcode='22023';end if;
  end if;
  if p_rules ? 'dateRanges' then
    if jsonb_typeof(p_rules->'dateRanges')<>'array' or jsonb_array_length(p_rules->'dateRanges')>100
      or exists(select 1 from jsonb_array_elements(p_rules->'dateRanges') r where jsonb_typeof(r)<>'object'
        or (select count(*) from jsonb_object_keys(r))<>2 or r->>'from' !~ '^\d{4}-\d{2}-\d{2}$' or r->>'to' !~ '^\d{4}-\d{2}-\d{2}$'
        or (r->>'from')::date>(r->>'to')::date) then raise exception 'CATALOG_RULE_INVALID' using errcode='22023';end if;
  end if;
  if p_rules ? 'channels' then
    if jsonb_typeof(p_rules->'channels')<>'array' or jsonb_array_length(p_rules->'channels')>5
      or exists(select 1 from jsonb_array_elements_text(p_rules->'channels') c where c not in ('onsite','pickup','delivery','booking','service'))
      or (select count(*) from jsonb_array_elements(p_rules->'channels'))<>(select count(distinct value#>>'{}') from jsonb_array_elements(p_rules->'channels')) then
      raise exception 'CATALOG_RULE_INVALID' using errcode='22023';end if;
  end if;
  -- The canonical booking quote has no item-quantity input yet. Do not persist a rule the booking engine cannot enforce.
  if p_rules ? 'maxQuantity' then raise exception 'CATALOG_RULE_REFERENCE_UNSUPPORTED' using errcode='22023';end if;
  foreach k in array array['maxPartySize'] loop
    if p_rules ? k and (jsonb_typeof(p_rules->k)<>'number' or p_rules->>k !~ '^[1-9][0-9]{0,5}$' or (p_rules->>k)::numeric>1000000) then
      raise exception 'CATALOG_RULE_INVALID' using errcode='22023';end if;
  end loop;
  if p_rules ? 'maxDurationMinutes' and (jsonb_typeof(p_rules->'maxDurationMinutes')<>'number' or p_rules->>'maxDurationMinutes' !~ '^[1-9][0-9]{0,3}$' or (p_rules->>'maxDurationMinutes')::integer>1440) then
    raise exception 'CATALOG_RULE_INVALID' using errcode='22023';end if;
  foreach k in array array['availabilityWindowIds','establishmentIds','staffIds'] loop
    if not p_rules ? k then continue;end if;v:=p_rules->k;
    if jsonb_typeof(v)<>'array' or jsonb_array_length(v)>2000
      or exists(select 1 from jsonb_array_elements(v) a where a#>>'{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
      or (select count(*) from jsonb_array_elements(v))<>(select count(distinct value#>>'{}') from jsonb_array_elements(v)) then raise exception 'CATALOG_RULE_INVALID' using errcode='22023';end if;
    for x in select value#>>'{}' from jsonb_array_elements(v) loop
      if k='establishmentIds' and x<>p_business::text then raise exception 'CATALOG_RULE_REFERENCE_INVALID' using errcode='22023';
      elsif k='staffIds' and not exists(select 1 from public.staff s where s.id=x::uuid and s.business_id=p_business and s.active) then raise exception 'CATALOG_RULE_REFERENCE_INVALID' using errcode='22023';
      elsif k='availabilityWindowIds' and not exists(select 1 from public.availability a where a.id=x::uuid and a.business_id=p_business and a.active) then raise exception 'CATALOG_RULE_REFERENCE_INVALID' using errcode='22023';end if;
    end loop;
  end loop;
end $$;

create function public.go_catalog_editor_save(p_scope jsonb,p_expected bigint,p_token text,p_request uuid,p_graph jsonb,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text:=go_catalog_private.editor_scope(p_scope); u uuid:=auth.uid(); current_rev bigint; result jsonb; command jsonb;
  prior go_catalog_private.editor_requests; items jsonb; i jsonb; old jsonb; cfg jsonb; payload jsonb; doc_rev bigint;
  arr jsonb; matched boolean; b text:=p_scope->>'businessId'; new_id text; s jsonb; meta jsonb; g jsonb; sg jsonb; m jsonb; history jsonb:='[]';
begin
  -- Same business booking lock; row locks also serialize existing management/config writers.
  perform pg_advisory_xact_lock(hashtextextended(case when p_scope->>'kind'='business' then 'go-booking:'||b else k end,0));
  if p_scope->>'kind'='business' then
    perform 1 from public.businesses where id=b::uuid for update;
    perform 1 from public.services where business_id=b::uuid order by id for update;
    perform 1 from public.business_settings where business_id=b::uuid for update;
    select coalesce(biz.ui_metadata,'{}'::jsonb)||coalesce(bs.payload,'{}'::jsonb) into cfg
      from public.businesses biz left join public.business_settings bs on bs.business_id=biz.id where biz.id=b::uuid;
  else
    select d.payload,d.revision into payload,doc_rev from public.go_owner_business_documents d where owner_id=u and document_key=p_scope->>'documentKey' for update;
    cfg:=payload->'config';
  end if;
  -- Revalidate revocation after waiting for locks.
  perform go_catalog_private.editor_scope(p_scope);
  command:=jsonb_build_object('expected',p_expected,'token',p_token,'graph',p_graph,'changes',p_changes);
  select * into prior from go_catalog_private.editor_requests where scope_key=k and request_id=p_request;
  if found then
    if prior.command_hash<>encode(sha256(convert_to(command::text,'UTF8')),'hex') then raise exception 'CATALOG_REQUEST_REUSED' using errcode='22023'; end if;
    -- Confirm the exact original operation, but return the current authoritative view (never a stale full catalogue copy).
    return public.go_catalog_editor_read(p_scope)||jsonb_build_object('acknowledgement',jsonb_build_object('requestId',p_request,'revision',prior.revision));
  end if;
  select revision into current_rev from go_catalog_private.editor_structures where scope_key=k for update;
  if coalesce(current_rev,0) is distinct from p_expected then raise exception 'CATALOG_STRUCTURE_STALE' using errcode='40001'; end if;
  items:=go_catalog_private.editor_items(p_scope);
  if p_token is distinct from md5(items::text) then raise exception 'CATALOG_ITEMS_STALE' using errcode='40001'; end if;
  if p_request is null or p_expected is null or p_expected<0 or p_graph->'scope' is distinct from p_scope
    or p_graph->>'version' is distinct from '1' or p_graph->>'revision' is distinct from p_expected::text
    or jsonb_typeof(p_graph->'version') is distinct from 'number' or jsonb_typeof(p_graph->'revision') is distinct from 'number'
    or jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes)>500
    or octet_length(command::text)>2000000 then raise exception 'CATALOG_COMMAND_INVALID' using errcode='22023'; end if;
  if (select count(*) from jsonb_array_elements(p_changes))<>(select count(distinct value->>'id') from jsonb_array_elements(p_changes)) then
    raise exception 'CATALOG_ITEM_DUPLICATE' using errcode='22023'; end if;
  for i in select value from jsonb_array_elements(p_changes) loop
    if (select count(*) from jsonb_object_keys(i))<>10 or not (i ?& array['id','kind','name','description','price','currency','duration','active','private','photos'])
      or jsonb_typeof(i->'id') is distinct from 'string' or length(i->>'id') not between 1 and 1024
      or coalesce(i->>'kind','') not in ('product','service') or jsonb_typeof(i->'name') is distinct from 'string' or length(trim(i->>'name')) not between 1 and 120
      or jsonb_typeof(i->'description') is distinct from 'string' or length(i->>'description')>1000
      or jsonb_typeof(i->'price') is distinct from 'number' or (i->>'price')::numeric not between 0 and 100000
      or coalesce(i->>'currency','') !~ '^[A-Z]{3}$' or jsonb_typeof(i->'active') is distinct from 'boolean'
      or jsonb_typeof(i->'private') is distinct from 'boolean' or (p_scope->>'kind'='owner-document' and i->>'private'<>'true')
      or coalesce(i->>'duration','') !~ '^[0-9]+$' or (i->>'duration')::integer>1440
      or (i->>'kind'='product' and i->>'duration'<>'0') or (i->>'kind'='service' and (i->>'duration')::integer<1)
      or jsonb_typeof(i->'photos') is distinct from 'array' or jsonb_array_length(i->'photos')>12
      then raise exception 'CATALOG_ITEM_INVALID' using errcode='22023'; end if;
    select value into old from jsonb_array_elements(items) where value->>'id'=i->>'id';
    history:=history||jsonb_build_array(jsonb_build_object('before',old,'after',i));
    for s in select value from jsonb_array_elements(i->'photos') loop
      if coalesce(old->'photos','[]'::jsonb) @> jsonb_build_array(s) then continue;end if;
      if jsonb_typeof(s)<>'string' or not (s#>>'{}' like 'go-storage:%' or s#>>'{}' ~ '^demo-catalog:[a-z0-9-]{1,64}$') then
        raise exception 'CATALOG_PHOTO_INVALID' using errcode='22023'; end if;
      -- Photo URL routes still authorize every private object; never persist signed URLs/local URIs.
      if s#>>'{}' like 'go-storage:owner/%' and s#>>'{}' not like 'go-storage:owner/'||u::text||'/'||(p_scope->>'documentKey')||'/%' then
        raise exception 'CATALOG_PHOTO_SCOPE' using errcode='42501'; end if;
      if s#>>'{}' like 'go-storage:%' and not (
        (p_scope->>'kind'='business' and s#>>'{}' ~ ('^go-storage:'||b||'/[0-9a-f-]{36}\.(jpg|png)$')) or
        (p_scope->>'kind'='owner-document' and s#>>'{}' ~ ('^go-storage:owner/'||u::text||'/'||(p_scope->>'documentKey')||'/[0-9a-f-]{36}\.(jpg|png)$'))
      ) then raise exception 'CATALOG_PHOTO_SCOPE' using errcode='42501';end if;
    end loop;
    if old is not null and (old->>'kind'<>i->>'kind' or old->>'currency'<>i->>'currency') then raise exception 'CATALOG_KIND_IMMUTABLE' using errcode='22023'; end if;
    if i->>'kind'='service' and old is not null and old->'active'<>i->'active' and not (
      p_scope->>'kind'='business' and (i->>'private'='true' or old->>'private'='true' and i->>'private'='false')) then
      raise exception 'CATALOG_USE_SERVICE_REMOVAL_FLOW' using errcode='22023';end if;
    new_id:=i->>'id';
    if p_scope->>'kind'='business' then
      if old is null and exists(select 1 from public.services where id=new_id::uuid) then raise exception 'CATALOG_ID_OCCUPIED' using errcode='42501'; end if;
      select ui_metadata into meta from public.services where id=new_id::uuid and business_id=b::uuid;
      if i->>'private'='false' and meta->>'timingConfigurationPending'='true' then raise exception 'CATALOG_USE_TIMING_EDITOR' using errcode='22023';end if;
      if old is not null and old->'duration'<>i->'duration' and meta->'timing' is not null then
        if meta->'timing'->>'mode' is distinct from 'simple' or jsonb_array_length(coalesce(meta->'timing'->'phases','[]'::jsonb))<>1 or meta->'timing' ? 'professionalTimings' then
          raise exception 'CATALOG_USE_TIMING_EDITOR' using errcode='22023';end if;
        meta:=jsonb_set(meta,'{timing,phases,0,durationMinutes}',i->'duration');
      end if;
      if old is null then meta:=coalesce(meta,'{}'::jsonb)||jsonb_build_object('visible',i->>'private'='false',
        'type',case when i->>'kind'='product' then 'product' else coalesce(cfg->>'subId',cfg->>'sectorId','service') end);end if;
      meta:=coalesce(meta,'{}'::jsonb)||jsonb_build_object('catalogKind',i->>'kind','description',i->>'description',
        'photoUris',i->'photos','photoUri',coalesce(i->'photos'->>0,'none'),'catalogEditorPrivate',i->'private');
      if old->>'private'='true' and i->>'private'='false' then meta:=meta||'{"visible":true}'::jsonb;end if;
      if old is null then
        insert into public.services(id,business_id,name,description,duration_minutes,price,currency,active,ui_metadata)
        values(new_id::uuid,b::uuid,i->>'name',i->>'description',(i->>'duration')::integer,(i->>'price')::numeric,i->>'currency',(i->>'active')::boolean,meta);
      else
        update public.services set name=i->>'name',description=i->>'description',duration_minutes=(i->>'duration')::integer,
          price=(i->>'price')::numeric,active=(i->>'active')::boolean,ui_metadata=meta,updated_at=now() where id=new_id::uuid and business_id=b::uuid;
      end if;
      if i->>'kind'='service' then cfg:=go_catalog_private.editor_service_config(cfg,b,i,old,coalesce((meta->>'customerCapacity')::integer,1));end if;
    elsif i->>'kind'='product' then
      if left(new_id,length(b||'_product_'))<>b||'_product_' then raise exception 'CATALOG_ID_INVALID' using errcode='22023'; end if;
      arr:='[]';matched:=false;
      for s in select value from jsonb_array_elements(coalesce(cfg->'catalogProducts','[]'::jsonb)) loop
        if s->>'id'=new_id then matched:=true;s:=s||jsonb_build_object('title',i->>'name','description',i->>'description','price',i->'price','active',i->'active','photoUris',i->'photos','photoUri',coalesce(i->'photos'->>0,'none')); end if;
        arr:=arr||jsonb_build_array(s);
      end loop;
      if not matched then arr:=arr||jsonb_build_array(jsonb_build_object('id',new_id,'businessId',b,'type','product','catalogKind','product',
        'title',i->>'name','description',i->>'description','price',i->'price','currency',i->>'currency','durationMinutes',0,
        'active',i->'active','visible',true,'priceKnown',true,'customerCapacity',1,'unitQuantity',1,'paymentRequired',false,
        'photoUris',i->'photos','photoUri',coalesce(i->'photos'->>0,'none')));end if;
      cfg:=jsonb_set(cfg,'{catalogProducts}',arr);
    else
      -- Owner service deactivation/deletion requires the existing dependency-aware service flow.
      if i->>'active'<>'true' then raise exception 'CATALOG_USE_SERVICE_REMOVAL_FLOW' using errcode='22023'; end if;
      if old is null and left(new_id,length(b||'_service_'))<>b||'_service_' then raise exception 'CATALOG_ID_INVALID' using errcode='22023';end if;
      cfg:=go_catalog_private.editor_service_config(cfg,b,i,old);
    end if;
  end loop;
  if p_scope->>'kind'='owner-document' and jsonb_array_length(p_changes)>0 then
    perform public.go_owner_business_save(p_scope->>'documentKey',doc_rev,jsonb_set(payload,'{config}',cfg));
  elsif p_scope->>'kind'='business' and exists(select 1 from jsonb_array_elements(p_changes) changed where changed->>'kind'='service') then
    if not exists(select 1 from public.business_settings where business_id=b::uuid) then raise exception 'CATALOG_CONFIG_REQUIRED' using errcode='22023';end if;
    if octet_length(cfg::text)>64000 then raise exception 'CATALOG_CONFIG_TOO_LARGE' using errcode='22023';end if;
    update public.business_settings set payload=cfg,updated_at=now() where business_id=b::uuid;
  end if;
  items:=go_catalog_private.editor_items(p_scope);
  -- SQL validation also protects direct RPC callers; business offer rules resolve against canonical booking context.
  if jsonb_typeof(p_graph->'groups') is distinct from 'array' or jsonb_typeof(p_graph->'subgroups') is distinct from 'array' or jsonb_typeof(p_graph->'memberships') is distinct from 'array'
    or (select count(*) from jsonb_object_keys(p_graph))<>6 or not (p_graph ?& array['version','revision','scope','groups','subgroups','memberships'])
    or jsonb_array_length(p_graph->'groups')>2000 or jsonb_array_length(p_graph->'subgroups')>10000 or jsonb_array_length(p_graph->'memberships')>20000
    then raise exception 'CATALOG_GRAPH_INVALID' using errcode='22023';end if;
  for g in select value from jsonb_array_elements((p_graph->'groups')||(p_graph->'subgroups')||(p_graph->'memberships')) loop
    if jsonb_typeof(g->'id') is distinct from 'string' or trim(g->>'id') is distinct from g->>'id' or g->>'id' ~ '[[:cntrl:]]'
      or coalesce(length(g->>'id'),0) not between 1 and 1024 or jsonb_typeof(g->'archived') is distinct from 'boolean'
      or jsonb_typeof(g->'order') is distinct from 'number' or coalesce(g->>'order','') !~ '^[0-9]+$' or (g->>'order')::integer>100000
      or jsonb_typeof(coalesce(g->'restrictions','{}'::jsonb)) is distinct from 'object' then
      raise exception 'CATALOG_GRAPH_RULES_OR_NODE_INVALID' using errcode='22023';end if;
  end loop;
  if p_scope->>'kind'='owner-document' and exists(select 1 from jsonb_array_elements((p_graph->'groups')||(p_graph->'subgroups')||(p_graph->'memberships')) node
    where coalesce(node->'restrictions','{}'::jsonb)<>'{}'::jsonb or node ? 'priceOverride') then
    raise exception 'CATALOG_RULES_NOT_ACTIVE' using errcode='22023';end if;
  if p_scope->>'kind'='business' then
    for g in select value from jsonb_array_elements((p_graph->'groups')||(p_graph->'subgroups')||(p_graph->'memberships')) loop
      perform go_catalog_private.editor_validate_rules(b::uuid,coalesce(g->'restrictions','{}'::jsonb));
    end loop;
  end if;
  if (select count(*) from jsonb_array_elements((p_graph->'groups')||(p_graph->'subgroups')||(p_graph->'memberships'))) <>
    (select count(distinct value->>'id') from jsonb_array_elements((p_graph->'groups')||(p_graph->'subgroups')||(p_graph->'memberships'))) then
    raise exception 'CATALOG_NODE_ID_DUPLICATE' using errcode='22023';end if;
  for g in select value from jsonb_array_elements(p_graph->'groups') loop
    if exists(select 1 from jsonb_object_keys(g) key where key not in ('id','name','order','archived','restrictions','originServiceId'))
      or g ? 'priceOverride' or jsonb_typeof(g->'name') is distinct from 'string' or coalesce(length(trim(g->>'name')),0) not between 1 and 120 or (g ? 'originServiceId' and not exists(select 1 from jsonb_array_elements(items) as nodes(value) where nodes.value->>'id'=g->>'originServiceId' and nodes.value->>'kind'='service')) then
      raise exception 'CATALOG_GROUP_INVALID' using errcode='22023';end if;
  end loop;
  for sg in select value from jsonb_array_elements(p_graph->'subgroups') loop
    if exists(select 1 from jsonb_object_keys(sg) key where key not in ('id','name','order','archived','restrictions','groupId'))
      or sg ? 'priceOverride' or jsonb_typeof(sg->'name') is distinct from 'string' or jsonb_typeof(sg->'groupId') is distinct from 'string'
      or coalesce(length(trim(sg->>'name')),0) not between 1 and 120 or not exists(select 1 from jsonb_array_elements(p_graph->'groups') as nodes(value) where nodes.value->>'id'=sg->>'groupId') then
      raise exception 'CATALOG_PARENT_MISSING' using errcode='22023';end if;
  end loop;
  for m in select value from jsonb_array_elements(p_graph->'memberships') loop
    if exists(select 1 from jsonb_object_keys(m) key where key not in ('id','itemId','subgroupId','order','archived','restrictions','priceOverride'))
      or jsonb_typeof(m->'itemId') is distinct from 'string' or jsonb_typeof(m->'subgroupId') is distinct from 'string'
      or not exists(select 1 from jsonb_array_elements(p_graph->'subgroups') as nodes(value) where nodes.value->>'id'=m->>'subgroupId')
      or not exists(select 1 from jsonb_array_elements(items) as nodes(value) where nodes.value->>'id'=m->>'itemId') then
      raise exception 'CATALOG_ITEM_OR_PARENT_MISSING' using errcode='22023';end if;
    if m ? 'priceOverride' and (jsonb_typeof(m->'priceOverride') is distinct from 'object'
      or (select count(*) from jsonb_object_keys(m->'priceOverride'))<>2
      or jsonb_typeof(m->'priceOverride'->'amountCents') is distinct from 'number' or m->'priceOverride'->>'amountCents' !~ '^[0-9]{1,10}$'
      or jsonb_typeof(m->'priceOverride'->'currency') is distinct from 'string' or m->'priceOverride'->>'currency' !~ '^[A-Z]{3}$'
      or not exists(select 1 from jsonb_array_elements(items) as nodes(value) where nodes.value->>'id'=m->>'itemId' and nodes.value->>'currency'=m->'priceOverride'->>'currency')) then
      raise exception 'CATALOG_OFFER_PRICE_INVALID' using errcode='22023';end if;
  end loop;
  if (select count(*) from jsonb_array_elements(p_graph->'memberships'))<>(select count(distinct (value->>'subgroupId',value->>'itemId')) from jsonb_array_elements(p_graph->'memberships')) then
    raise exception 'CATALOG_MEMBERSHIP_DUPLICATE' using errcode='22023';end if;
  p_graph:=jsonb_set(p_graph,'{revision}',to_jsonb(p_expected+1));
  insert into go_catalog_private.editor_structures(scope_key,owner_id,revision,graph) values(k,u,p_expected+1,p_graph)
    on conflict(scope_key) do update set revision=excluded.revision,graph=excluded.graph,updated_at=now();
  insert into go_catalog_private.editor_revisions(scope_key,revision,graph,item_changes,actor) values(k,p_expected+1,p_graph,history,u);
  result:=public.go_catalog_editor_read(p_scope)||jsonb_build_object('acknowledgement',jsonb_build_object('requestId',p_request,'revision',p_expected+1));
  insert into go_catalog_private.editor_requests(scope_key,request_id,command_hash,revision)
    values(k,p_request,encode(sha256(convert_to(command::text,'UTF8')),'hex'),p_expected+1);
  return result;
end $$;

revoke all on function go_catalog_private.editor_scope(jsonb),go_catalog_private.editor_items(jsonb),go_catalog_private.editor_legacy_id(text,text),
 go_catalog_private.editor_validate_rules(uuid,jsonb),go_catalog_private.editor_rule_pass(uuid,jsonb,timestamptz,uuid,integer,integer,text,integer),
 go_catalog_private.editor_quote(uuid,uuid[],uuid[],text[],timestamptz,uuid,integer,text,integer),
 go_catalog_private.editor_discount_quote(uuid,uuid[],uuid[],text[],timestamptz,uuid,integer,text,integer),
 go_catalog_private.editor_discount_prices(uuid,uuid[],uuid[],text[],timestamptz[],uuid,integer) from public,anon,authenticated;
revoke all on function go_catalog_private.editor_service_config(jsonb,text,jsonb,jsonb,integer) from public,anon,authenticated;
revoke all on function public.go_catalog_editor_read(jsonb), public.go_catalog_editor_save(jsonb,bigint,text,uuid,jsonb,jsonb),
 public.go_catalog_editor_quote(uuid,uuid[],uuid[],text[]),public.go_catalog_editor_discount_quote(uuid,uuid[],uuid[],text[],timestamptz,uuid,integer),
 public.go_catalog_editor_discount_prices(uuid,uuid[],uuid[],text[],timestamptz[],uuid,integer) from public,anon;
grant execute on function public.go_catalog_editor_read(jsonb), public.go_catalog_editor_save(jsonb,bigint,text,uuid,jsonb,jsonb),
 public.go_catalog_editor_quote(uuid,uuid[],uuid[],text[]),public.go_catalog_editor_discount_quote(uuid,uuid[],uuid[],text[],timestamptz,uuid,integer),
 public.go_catalog_editor_discount_prices(uuid,uuid[],uuid[],text[],timestamptz[],uuid,integer) to authenticated;
grant execute on function go_catalog_private.editor_quote(uuid,uuid[],uuid[],text[],timestamptz,uuid,integer,text,integer),
 go_catalog_private.editor_discount_quote(uuid,uuid[],uuid[],text[],timestamptz,uuid,integer,text,integer),
 go_catalog_private.editor_discount_prices(uuid,uuid[],uuid[],text[],timestamptz[],uuid,integer) to authenticated;
-- No rollback deletes data. Disable the entry point; retain structures/revisions for recovery.


notify pgrst, 'reload schema';
commit;
