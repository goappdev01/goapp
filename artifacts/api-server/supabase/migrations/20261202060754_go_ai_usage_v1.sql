-- A fresh usage ledger. The cumulative pilot budget and its existing requests keep their current semantics.
create table go_ai_private.usage_settings (
  singleton boolean primary key default true check(singleton),
  retention_days integer check(retention_days between 1 and 3650),
  last_purge date
);
insert into go_ai_private.usage_settings(singleton) values(true);

create table go_ai_private.usage_tariffs (
  provider text not null,
  model text not null,
  effective_from timestamptz not null,
  currency text not null check(currency ~ '^[A-Z]{3}$'),
  input_rate numeric check(input_rate between 0 and 1000000000),
  output_rate numeric check(output_rate between 0 and 1000000000),
  cached_rate numeric check(cached_rate between 0 and 1000000000),
  second_rate numeric check(second_rate between 0 and 1000000000),
  eur_rate numeric check(eur_rate > 0 and eur_rate <= 1000000),
  source text not null check(length(source) between 1 and 300),
  fx_source text check(length(fx_source) between 1 and 300),
  check(eur_rate is null or currency = 'EUR' and eur_rate = 1 or currency <> 'EUR' and fx_source is not null),
  primary key(provider,model,effective_from)
);

create table go_ai_private.usage_attempts (
  environment text not null check(environment in ('demo','production','internal')),
  request_id uuid not null,
  attempt integer not null check(attempt between 1 and 100),
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null check(module in ('central','catalog','booking','planner','transcription')),
  provider text not null check(provider ~ '^[a-z0-9_-]{1,48}$'),
  model text not null check(model ~ '^[a-zA-Z0-9._:-]{1,100}$'),
  started_at timestamptz not null default clock_timestamp(),
  settled_at timestamptz,
  outcome text not null default 'unknown' check(outcome in ('unknown','success','incomplete','provider_error')),
  input_tokens bigint check(input_tokens >= 0),
  output_tokens bigint check(output_tokens >= 0),
  cached_tokens bigint check(cached_tokens >= 0),
  reasoning_tokens bigint check(reasoning_tokens >= 0),
  audio_input_tokens bigint check(audio_input_tokens >= 0),
  audio_output_tokens bigint check(audio_output_tokens >= 0),
  audio_seconds numeric check(audio_seconds >= 0),
  estimated_original numeric,
  estimated_eur numeric,
  currency text,
  tariff_from timestamptz,
  eur_rate numeric,
  provider_request_id text check(provider_request_id ~ '^[a-zA-Z0-9._:-]{1,150}$'),
  actual_model text check(actual_model ~ '^[a-zA-Z0-9._:-]{1,100}$'),
  actual_original numeric check(actual_original between 0 and 1000000000),
  actual_currency text check(actual_currency ~ '^[A-Z]{3}$'),
  actual_reference text check(length(actual_reference) between 1 and 150),
  primary key(environment,request_id,attempt)
);
create index go_ai_usage_scan on go_ai_private.usage_attempts(environment,started_at desc,request_id,attempt);
create index go_ai_usage_retention on go_ai_private.usage_attempts(started_at);

create table go_ai_private.usage_audit (
  actor uuid references auth.users(id) on delete set null,
  event text not null check(event in ('retention','tariff','reconciliation','demo_policy')),
  changed_at timestamptz not null default clock_timestamp(),
  details jsonb not null
);

alter table go_ai_private.usage_settings enable row level security;
alter table go_ai_private.usage_tariffs enable row level security;
alter table go_ai_private.usage_attempts enable row level security;
alter table go_ai_private.usage_audit enable row level security;
revoke all on go_ai_private.usage_settings,go_ai_private.usage_tariffs,go_ai_private.usage_attempts,go_ai_private.usage_audit from public, anon, authenticated;

-- Limits are enabled only by explicitly configuring the DEMO scope. Production never enters this gate.
create table go_ai_private.demo_policy (
  subject text primary key check(subject='global' or subject ~ '^[0-9a-f-]{36}$'),
  limits jsonb not null,
  suspended_until timestamptz
);
create table go_ai_private.demo_alerts (
  day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  hits bigint not null default 1,
  primary key(day,user_id,reason)
);
alter table go_ai_private.demo_policy enable row level security;
alter table go_ai_private.demo_alerts enable row level security;
revoke all on go_ai_private.demo_policy,go_ai_private.demo_alerts from public,anon,authenticated;
alter table go_ai_private.usage_attempts add column max_input bigint, add column max_output bigint,
  add column reserved_eur numeric, add column fingerprint text;
create index go_ai_usage_user on go_ai_private.usage_attempts(environment,user_id,started_at desc);

create function go_ai_private.demo_admit(subject_id uuid, request go_ai_private.usage_attempts)
returns text language plpgsql set search_path='' as $$
declare
  p go_ai_private.demo_policy;
  scope_user uuid;
  quota record;
  window_seconds integer;
  duplicate_seconds integer;
  day_start timestamptz := date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
begin
  if request.environment<>'demo' then return null;end if;
  perform pg_catalog.pg_advisory_xact_lock(617211,9145);
  for p in select * from go_ai_private.demo_policy where subject in ('global',subject_id::text) order by subject loop
    if p.suspended_until>now() then return 'suspended';end if;
    scope_user := case when p.subject='global' then null else subject_id end;
    window_seconds := (p.limits->>'windowSeconds')::integer;
    duplicate_seconds := (p.limits->>'duplicateSeconds')::integer;
    if p.limits->>'dailyEur' is not null and request.reserved_eur is null then return 'unknown_budget';end if;
    select count(*) filter(where started_at>=now()-make_interval(secs=>window_seconds)) as frequency,
      count(*) filter(where settled_at is null and started_at>=now()-interval '2 minutes') as concurrent,
      count(*) filter(where user_id=subject_id and fingerprint=request.fingerprint
        and started_at>=now()-make_interval(secs=>duplicate_seconds)) as repeated,
      sum(case when settled_at is not null and input_tokens is not null and output_tokens is not null
          then input_tokens+output_tokens else max_input+max_output end) filter(where started_at>=day_start) as tokens,
      count(*) filter(where started_at>=day_start and coalesce(input_tokens+output_tokens,max_input+max_output) is null) as unknown_tokens,
      sum(coalesce(estimated_eur,reserved_eur)) filter(where started_at>=day_start) as euros,
      count(*) filter(where started_at>=day_start and coalesce(estimated_eur,reserved_eur) is null) as unknown_euros
    into quota from go_ai_private.usage_attempts where environment='demo'
      and (scope_user is null or user_id=scope_user)
      and started_at>=least(day_start,now()-make_interval(secs=>window_seconds),now()-make_interval(secs=>duplicate_seconds),now()-interval '2 minutes');
    if quota.repeated >= (p.limits->>'maxRepeated')::integer then return 'repetition';end if;
    if quota.frequency >= (p.limits->>'maxWindowCalls')::integer then return 'frequency';end if;
    if quota.concurrent >= (p.limits->>'maxConcurrent')::integer then return 'concurrency';end if;
    if p.limits->>'dailyTokens' is not null and (request.max_input is null or request.max_output is null or quota.unknown_tokens>0
      or coalesce(quota.tokens,0)+request.max_input+request.max_output>(p.limits->>'dailyTokens')::bigint) then return 'tokens';end if;
    if p.limits->>'dailyEur' is not null and (quota.unknown_euros>0 or coalesce(quota.euros,0)+request.reserved_eur>(p.limits->>'dailyEur')::numeric) then return 'budget';end if;
  end loop;
  return null;
end;
$$;
revoke all on function go_ai_private.demo_admit(uuid,go_ai_private.usage_attempts) from public,anon,authenticated;

create function public.go_ai_usage_control(p_secret text,p_operation text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  scope text := p_payload->>'environment';
  rid uuid;
  nth integer;
  config go_ai_private.usage_settings;
  entry go_ai_private.usage_attempts;
  tariff go_ai_private.usage_tariffs;
  start_at timestamptz;
  end_at timestamptz;
  amount numeric;
  rows_skipped integer;
  result jsonb;
  blocked_reason text;
  target text;
begin
  if caller is null or not exists(select 1 from go_ai_private.test_budget b where b.id and b.secret_hash is not null
    and length(p_secret)>=64 and b.secret_hash=pg_catalog.sha256(pg_catalog.convert_to(p_secret,'UTF8'))) then
    raise exception 'AI_USAGE_DENIED' using errcode='42501';
  end if;
  if p_operation not in ('start','finish') and not exists(select 1 from public.admin_memberships m
    where m.user_id=caller and m.level='owner' and m.active) then
    raise exception 'AI_USAGE_DENIED' using errcode='42501';
  end if;
  select * into config from go_ai_private.usage_settings where singleton;
  if config.retention_days is not null and config.last_purge is distinct from (now() at time zone 'UTC')::date then
    update go_ai_private.usage_settings set last_purge=(now() at time zone 'UTC')::date
      where singleton and last_purge is distinct from (now() at time zone 'UTC')::date returning * into config;
    if found then
      delete from go_ai_private.usage_attempts where started_at<now()-make_interval(days=>config.retention_days);
      delete from go_ai_private.usage_audit where changed_at<now()-make_interval(days=>config.retention_days);
      delete from go_ai_private.demo_alerts where day<(now() at time zone 'UTC')::date-config.retention_days;
    else
      select * into config from go_ai_private.usage_settings where singleton;
    end if;
  end if;

  if p_operation='demoPolicy' then
    perform pg_catalog.pg_advisory_xact_lock(617211,9145);
    target := lower(p_payload->>'subject');
    insert into go_ai_private.demo_policy(subject,limits,suspended_until)
      values(target,p_payload->'limits',(p_payload->>'suspendedUntil')::timestamptz)
      on conflict(subject) do update set limits=excluded.limits,suspended_until=excluded.suspended_until;
    insert into go_ai_private.usage_audit(actor,event,details) values(caller,'demo_policy',p_payload);
    return jsonb_build_object('saved',true);
  elsif p_operation='demoPolicies' then
    return jsonb_build_object('policies',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from go_ai_private.demo_policy p),
      'audit',(select coalesce(jsonb_agg(to_jsonb(k) order by k.changed_at desc),'[]') from
        (select actor,changed_at,details from go_ai_private.usage_audit where event='demo_policy' order by changed_at desc limit 25) k),
      'alerts',(select coalesce(jsonb_agg(to_jsonb(a) order by a.day desc,a.hits desc),'[]') from
        (select * from go_ai_private.demo_alerts order by day desc,hits desc limit 100) a));
  elsif p_operation='retention' then
    if (p_payload->>'days')::integer not between 1 and 3650 or p_payload->>'days' is null then raise exception 'AI_USAGE_INVALID';end if;
    update go_ai_private.usage_settings set retention_days=(p_payload->>'days')::integer,last_purge=null where singleton returning * into config;
    delete from go_ai_private.usage_attempts where started_at<now()-make_interval(days=>config.retention_days);
    delete from go_ai_private.usage_audit where changed_at<now()-make_interval(days=>config.retention_days);
    delete from go_ai_private.demo_alerts where day<(now() at time zone 'UTC')::date-config.retention_days;
    insert into go_ai_private.usage_audit(actor,event,details) values(caller,'retention',jsonb_build_object('days',config.retention_days));
    return jsonb_build_object('retentionDays',config.retention_days);
  elsif p_operation='tariff' then
    if coalesce(p_payload->>'provider','') !~ '^[a-z0-9_-]{1,48}$' or coalesce(p_payload->>'model','') !~ '^[a-zA-Z0-9._:-]{1,100}$' then raise exception 'AI_USAGE_INVALID';end if;
    insert into go_ai_private.usage_tariffs(provider,model,effective_from,currency,input_rate,output_rate,cached_rate,second_rate,eur_rate,source,fx_source)
    values(p_payload->>'provider',p_payload->>'model',(p_payload->>'effectiveFrom')::timestamptz,p_payload->>'currency',
      (p_payload->>'inputRate')::numeric,(p_payload->>'outputRate')::numeric,(p_payload->>'cachedRate')::numeric,(p_payload->>'secondRate')::numeric,
      case when p_payload->>'currency'='EUR' then 1 else (p_payload->>'eurRate')::numeric end,
      nullif(btrim(p_payload->>'source'),''),nullif(btrim(p_payload->>'fxSource'),'')) returning * into tariff;
    insert into go_ai_private.usage_audit(actor,event,details) values(caller,'tariff',to_jsonb(tariff));
    return jsonb_build_object('saved',true);
  elsif p_operation='tariffs' then
    return (select coalesce(jsonb_agg(to_jsonb(t) order by t.effective_from desc),'[]'::jsonb) from
      (select * from go_ai_private.usage_tariffs order by effective_from desc limit 100) t);
  end if;

  if scope is null or scope not in ('demo','production','internal') then raise exception 'AI_USAGE_INVALID';end if;
  if p_operation in ('start','finish','reconcile') then
    rid := (p_payload->>'requestId')::uuid;
    nth := (p_payload->>'attempt')::integer;
    if p_operation='start' then
      if config.retention_days is null then raise exception 'AI_USAGE_UNCONFIGURED';end if;
      entry.environment:=scope;entry.request_id:=rid;entry.attempt:=nth;entry.user_id:=caller;
      entry.module:=p_payload->>'module';entry.provider:=p_payload->>'provider';entry.model:=p_payload->>'model';entry.started_at:=clock_timestamp();
      entry.max_input:=(p_payload->>'maxInput')::bigint;entry.max_output:=(p_payload->>'maxOutput')::bigint;
      entry.fingerprint:=case when scope='demo' and p_payload->>'fingerprint' ~ '^[0-9a-f]{64}$' then p_payload->>'fingerprint' end;
      if scope='demo' then
        -- Budget reservations and limit evaluation share the same transaction lock.
        perform pg_catalog.pg_advisory_xact_lock(617211,9145);
        if exists(select 1 from go_ai_private.demo_policy where subject in ('global',caller::text) and limits->>'dailyEur' is not null) then
          select * into tariff from go_ai_private.usage_tariffs where provider=entry.provider and model=entry.model
            and effective_from<=entry.started_at order by effective_from desc limit 1;
          entry.reserved_eur := case when tariff.input_rate is not null then
            (greatest(tariff.input_rate,tariff.cached_rate)*entry.max_input+tariff.output_rate*entry.max_output)*tariff.eur_rate/1000000 end;
        end if;
        blocked_reason := go_ai_private.demo_admit(caller,entry);
        if blocked_reason is not null then
          insert into go_ai_private.demo_alerts(day,user_id,reason) values((now() at time zone 'UTC')::date,caller,blocked_reason)
            on conflict(day,user_id,reason) do update set hits=go_ai_private.demo_alerts.hits+1;
          return jsonb_build_object('started',false,'suspended',blocked_reason='suspended');
        end if;
      end if;
      insert into go_ai_private.usage_attempts(environment,request_id,attempt,user_id,module,provider,model,started_at,max_input,max_output,reserved_eur,fingerprint)
        values(scope,rid,nth,caller,entry.module,entry.provider,entry.model,entry.started_at,entry.max_input,entry.max_output,entry.reserved_eur,entry.fingerprint);
      return jsonb_build_object('started',true);
    end if;
    select * into entry from go_ai_private.usage_attempts where environment=scope and request_id=rid and attempt=nth
      and (p_operation='reconcile' or user_id=caller) for update;
    if not found then raise exception 'AI_USAGE_DENIED' using errcode='42501';end if;
    if p_operation='reconcile' then
      if p_payload->>'amount' is null or coalesce(p_payload->>'currency','') !~ '^[A-Z]{3}$' or length(btrim(coalesce(p_payload->>'reference','')))<1 then
        raise exception 'AI_USAGE_INVALID';end if;
      update go_ai_private.usage_attempts set actual_original=(p_payload->>'amount')::numeric,
        actual_currency=p_payload->>'currency',actual_reference=btrim(p_payload->>'reference') where environment=scope and request_id=rid and attempt=nth;
      insert into go_ai_private.usage_audit(actor,event,details) values(caller,'reconciliation',p_payload);
      return jsonb_build_object('saved',true);
    end if;
    if entry.settled_at is not null then return jsonb_build_object('settled',true);end if;
    entry.input_tokens := (p_payload->>'input')::bigint;
    entry.output_tokens := (p_payload->>'output')::bigint;
    entry.cached_tokens := (p_payload->>'cached')::bigint;
    entry.reasoning_tokens := (p_payload->>'reasoning')::bigint;
    entry.audio_input_tokens := (p_payload->>'audioInput')::bigint;
    entry.audio_output_tokens := (p_payload->>'audioOutput')::bigint;
    entry.audio_seconds := (p_payload->>'seconds')::numeric;
    select t.* into tariff from go_ai_private.usage_tariffs t where t.provider=entry.provider and t.model=entry.model
      and t.effective_from<=entry.started_at order by t.effective_from desc limit 1;
    if entry.audio_seconds is not null then
      amount := entry.audio_seconds*tariff.second_rate;
    elsif entry.input_tokens is not null and entry.output_tokens is not null
      and coalesce(entry.cached_tokens,0)<=entry.input_tokens and coalesce(entry.audio_input_tokens,0)=0 and coalesce(entry.audio_output_tokens,0)=0
      and (entry.cached_tokens is not null or tariff.cached_rate is null or tariff.cached_rate=tariff.input_rate) then
      amount := ((entry.input_tokens-coalesce(entry.cached_tokens,0))*tariff.input_rate+entry.output_tokens*tariff.output_rate
        +case when entry.cached_tokens>0 then entry.cached_tokens*tariff.cached_rate else 0 end)/1000000;
    end if;
    update go_ai_private.usage_attempts set settled_at=clock_timestamp(),outcome=p_payload->>'outcome',
      provider_request_id=p_payload->>'providerRequestId',actual_model=p_payload->>'actualModel',
      input_tokens=entry.input_tokens,output_tokens=entry.output_tokens,cached_tokens=entry.cached_tokens,reasoning_tokens=entry.reasoning_tokens,
      audio_input_tokens=entry.audio_input_tokens,audio_output_tokens=entry.audio_output_tokens,audio_seconds=entry.audio_seconds,
      currency=tariff.currency,tariff_from=tariff.effective_from,eur_rate=tariff.eur_rate,
      estimated_original=amount,estimated_eur=amount*tariff.eur_rate where environment=scope and request_id=rid and attempt=nth;
    return jsonb_build_object('settled',true);
  end if;

  if p_operation<>'report' then raise exception 'AI_USAGE_INVALID';end if;
  start_at := (p_payload->>'from')::timestamptz;
  end_at := (p_payload->>'until')::timestamptz;
  rows_skipped := coalesce((p_payload->>'offset')::integer,0);
  if start_at is null or end_at is null or end_at<=start_at or end_at-start_at>interval '367 days'
    or rows_skipped not between 0 and 1000000 then raise exception 'AI_USAGE_INVALID';end if;
  with usage as materialized (
    select a.* from go_ai_private.usage_attempts a where a.environment=scope
      and a.started_at>=greatest(start_at,now()-make_interval(days=>config.retention_days)) and a.started_at<end_at
      and (p_payload->>'userId' is null or a.user_id=(p_payload->>'userId')::uuid)
      and (p_payload->>'module' is null or a.module=p_payload->>'module')
  ), totals as (
    select count(*) as attempts,count(distinct request_id) as requests,count(distinct user_id) as users,
      sum(input_tokens) as "inputTokens",sum(output_tokens) as "outputTokens",sum(audio_seconds) as "audioSeconds",
      count(*) filter(where input_tokens is null or output_tokens is null) as "unknownTokens",
      sum(estimated_eur) as "estimatedEur",count(*) filter(where estimated_eur is null) as "unknownCost",
      case when count(*)=count(estimated_eur) then sum(estimated_eur)/nullif(count(distinct user_id),0) end as "averageEurPerUser"
    from usage
  ), history as (
    select * from usage order by started_at desc,request_id,attempt offset rows_skipped limit 50
  ), modules as (
    select module,count(distinct request_id) requests,count(*) attempts,sum(estimated_eur) "estimatedEur",
      count(*) filter(where estimated_eur is null) "unknownCost" from usage group by module
  ), users as (
    select user_id,count(distinct request_id) requests,count(*) attempts,sum(estimated_eur) "estimatedEur",
      count(*) filter(where estimated_eur is null) "unknownCost" from usage group by user_id
      order by sum(estimated_eur) desc nulls last,count(*) desc,user_id limit 100
  ), reconciled as (
    select actual_currency currency,sum(actual_original) amount,count(*) attempts from usage
      where actual_original is not null group by actual_currency
  ), estimates as (
    select currency,sum(estimated_original) amount,count(*) attempts from usage
      where estimated_original is not null group by currency
  )
  select jsonb_build_object('retentionDays',config.retention_days,'totals',to_jsonb(totals),
    'modules',(select coalesce(jsonb_agg(to_jsonb(m) order by m."estimatedEur" desc nulls last,m.attempts desc),'[]') from modules m),
    'users',(select coalesce(jsonb_agg(to_jsonb(u) order by u."estimatedEur" desc nulls last,u.attempts desc,u.user_id),'[]') from users u),
    'reconciled',(select coalesce(jsonb_agg(to_jsonb(r) order by r.currency),'[]') from reconciled r),
    'estimates',(select coalesce(jsonb_agg(to_jsonb(e) order by e.currency),'[]') from estimates e),
    'history',(select coalesce(jsonb_agg(to_jsonb(h)-'fingerprint' order by h.started_at desc,h.request_id,h.attempt),'[]') from history h))
  into result from totals;
  return result;
end;
$$;
revoke all on function public.go_ai_usage_control(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.go_ai_usage_control(text,text,jsonb) to authenticated;
