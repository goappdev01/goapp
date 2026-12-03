-- PROPOSAL ONLY: not applied. Requires the owner's separate migration authorization.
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
declare k text:=go_catalog_private.editor_scope(p_scope); items jsonb; graph jsonb; cfg jsonb; layout jsonb:='[]'; i jsonb; raw jsonb; sources jsonb; source jsonb; group_order bigint;
begin
  items:=go_catalog_private.editor_items(p_scope);
  select s.graph into graph from go_catalog_private.editor_structures s where s.scope_key=k and owner_id=auth.uid();
  if p_scope->>'kind'='owner-document' then
    select payload->'config' into cfg from public.go_owner_business_documents where owner_id=auth.uid() and document_key=p_scope->>'documentKey';
  else select coalesce(b.ui_metadata,'{}'::jsonb)||coalesce(bs.payload,'{}'::jsonb) into cfg from public.businesses b left join public.business_settings bs on bs.business_id=b.id where b.id=(p_scope->>'businessId')::uuid; end if;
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
  return jsonb_build_object('scope',p_scope,'graph',graph,'items',items,'catalogToken',md5(items::text),'initialLayout',layout,
    'activity',jsonb_build_object('sector',coalesce(cfg->>'sectorId',''),'activity',coalesce(cfg->>'subId','')),
    'capabilities',jsonb_build_object('edit',true,'operationalRules',false));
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
    select bs.payload into cfg from public.business_settings bs where business_id=b::uuid for update;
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
    if octet_length(cfg::text)>64000 then raise exception 'CATALOG_CONFIG_TOO_LARGE' using errcode='22023';end if;
    update public.business_settings set payload=cfg,updated_at=now() where business_id=b::uuid;
  end if;
  items:=go_catalog_private.editor_items(p_scope);
  -- SQL validation protects direct RPC callers too. Rules/offer pricing remain unavailable, never silently ignored.
  if jsonb_typeof(p_graph->'groups') is distinct from 'array' or jsonb_typeof(p_graph->'subgroups') is distinct from 'array' or jsonb_typeof(p_graph->'memberships') is distinct from 'array'
    or (select count(*) from jsonb_object_keys(p_graph))<>6 or not (p_graph ?& array['version','revision','scope','groups','subgroups','memberships'])
    or jsonb_array_length(p_graph->'groups')>2000 or jsonb_array_length(p_graph->'subgroups')>10000 or jsonb_array_length(p_graph->'memberships')>20000
    then raise exception 'CATALOG_GRAPH_INVALID' using errcode='22023';end if;
  for g in select value from jsonb_array_elements((p_graph->'groups')||(p_graph->'subgroups')||(p_graph->'memberships')) loop
    if jsonb_typeof(g->'id') is distinct from 'string' or trim(g->>'id') is distinct from g->>'id' or g->>'id' ~ '[[:cntrl:]]'
      or coalesce(length(g->>'id'),0) not between 1 and 1024 or jsonb_typeof(g->'archived') is distinct from 'boolean'
      or jsonb_typeof(g->'order') is distinct from 'number' or coalesce(g->>'order','') !~ '^[0-9]+$' or (g->>'order')::integer>100000
      or coalesce(g->'restrictions','{}'::jsonb)<>'{}'::jsonb or g ? 'priceOverride' then
      raise exception 'CATALOG_GRAPH_RULES_OR_NODE_INVALID' using errcode='22023';end if;
  end loop;
  if (select count(*) from jsonb_array_elements((p_graph->'groups')||(p_graph->'subgroups')||(p_graph->'memberships'))) <>
    (select count(distinct value->>'id') from jsonb_array_elements((p_graph->'groups')||(p_graph->'subgroups')||(p_graph->'memberships'))) then
    raise exception 'CATALOG_NODE_ID_DUPLICATE' using errcode='22023';end if;
  for g in select value from jsonb_array_elements(p_graph->'groups') loop
    if exists(select 1 from jsonb_object_keys(g) key where key not in ('id','name','order','archived','restrictions','originServiceId'))
      or jsonb_typeof(g->'name') is distinct from 'string' or coalesce(length(trim(g->>'name')),0) not between 1 and 120 or (g ? 'originServiceId' and not exists(select 1 from jsonb_array_elements(items) as nodes(value) where nodes.value->>'id'=g->>'originServiceId' and nodes.value->>'kind'='service')) then
      raise exception 'CATALOG_GROUP_INVALID' using errcode='22023';end if;
  end loop;
  for sg in select value from jsonb_array_elements(p_graph->'subgroups') loop
    if exists(select 1 from jsonb_object_keys(sg) key where key not in ('id','name','order','archived','restrictions','groupId'))
      or jsonb_typeof(sg->'name') is distinct from 'string' or jsonb_typeof(sg->'groupId') is distinct from 'string'
      or coalesce(length(trim(sg->>'name')),0) not between 1 and 120 or not exists(select 1 from jsonb_array_elements(p_graph->'groups') as nodes(value) where nodes.value->>'id'=sg->>'groupId') then
      raise exception 'CATALOG_PARENT_MISSING' using errcode='22023';end if;
  end loop;
  for m in select value from jsonb_array_elements(p_graph->'memberships') loop
    if exists(select 1 from jsonb_object_keys(m) key where key not in ('id','itemId','subgroupId','order','archived','restrictions'))
      or jsonb_typeof(m->'itemId') is distinct from 'string' or jsonb_typeof(m->'subgroupId') is distinct from 'string'
      or not exists(select 1 from jsonb_array_elements(p_graph->'subgroups') as nodes(value) where nodes.value->>'id'=m->>'subgroupId')
      or not exists(select 1 from jsonb_array_elements(items) as nodes(value) where nodes.value->>'id'=m->>'itemId') then
      raise exception 'CATALOG_ITEM_OR_PARENT_MISSING' using errcode='22023';end if;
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

revoke all on function go_catalog_private.editor_scope(jsonb),go_catalog_private.editor_items(jsonb),go_catalog_private.editor_legacy_id(text,text) from public,anon,authenticated;
revoke all on function go_catalog_private.editor_service_config(jsonb,text,jsonb,jsonb,integer) from public,anon,authenticated;
revoke all on function public.go_catalog_editor_read(jsonb), public.go_catalog_editor_save(jsonb,bigint,text,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.go_catalog_editor_read(jsonb), public.go_catalog_editor_save(jsonb,bigint,text,uuid,jsonb,jsonb) to authenticated;
-- No rollback deletes data. Disable the entry point; retain structures/revisions for recovery.
