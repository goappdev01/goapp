-- Prepared and tested locally. Never apply to production without authorization.
begin;
alter table go_print_private.order_secrets
  add column access_expires_at timestamptz not null default (now()+interval '30 days'),
  add column access_revoked_at timestamptz;
-- Existing links do not acquire a fresh lifetime by applying this migration.
update go_print_private.order_secrets s set access_expires_at=o.created_at+interval '30 days'
  from public.print_orders o where o.business_id=s.business_id and o.id=s.order_id;
grant update(access_revoked_at) on go_print_private.order_secrets to go_print_backend;
-- Existing FORCE RLS and business-scoped policies continue to apply.
comment on column go_print_private.order_secrets.access_expires_at is
  'Private read/control link validity, independent of document retention and authenticated ownership.';
commit;
