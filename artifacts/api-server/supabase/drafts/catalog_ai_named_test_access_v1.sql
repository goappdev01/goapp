-- REVIEW ONLY. Not activated centrally. Requires separate owner approval.
-- Transaction caller must set LOCAL go.catalog_ai_test_user to the specifically approved existing account.
-- Keeps the cumulative USD 4 envelope, capability secret, reservation/settlement and booking restrictions.
do $catalog_access$
declare
  target uuid:=nullif(current_setting('go.catalog_ai_test_user',true),'')::uuid;
  original text:='or not exists(select 1 from public.admin_memberships where user_id = caller and active = true)';
  scoped text:='or (not exists(select 1 from public.admin_memberships where user_id = caller and active = true) and p_operation not in (''status'',''reserve'',''settle''))';
  definition text;
begin
  if target is null or not exists(select 1 from auth.users where id=target and email_confirmed_at is not null)
    or not exists(select 1 from public.businesses where owner_id=target and verified=true) then
    raise exception 'CATALOG_AI_NAMED_OWNER_REQUIRED';
  end if;
  select pg_get_functiondef('public.go_ai_test_control(text,text,jsonb)'::regprocedure) into definition;
  if position(scoped in definition)=0 then
    if position(original in definition)=0 then raise exception 'CATALOG_AI_GUARD_CHANGED_REVIEW_REQUIRED';end if;
    execute replace(definition,original,scoped);
  end if;
  update go_ai_private.test_budget
    set authorized_users=case when target=any(authorized_users) then authorized_users else array_append(authorized_users,target) end
    where id and limit_micro_usd<=4000000;
  if not found then raise exception 'CATALOG_AI_BUDGET_REVIEW_REQUIRED';end if;
end
$catalog_access$;
