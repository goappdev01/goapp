begin;
create table go_print_private.order_reviews (
 business_id uuid not null,order_id uuid not null,required boolean not null default true,
 accepted_hash text,accepted_at timestamptz,accepted_actor text,
 primary key(business_id,order_id),foreign key(order_id,business_id) references public.print_orders(id,business_id)
);
create table go_print_private.document_review_versions (
 business_id uuid not null,order_id uuid not null,document_id uuid not null,
 revision integer not null default 1 check(revision>0),fingerprint text,
 primary key(business_id,document_id),foreign key(document_id,business_id) references public.print_documents(id,business_id),
 foreign key(order_id,business_id) references public.print_orders(id,business_id)
);
create table go_print_private.document_acceptances (
 id uuid primary key,business_id uuid not null,order_id uuid not null,document_id uuid not null,
 kind text not null check(kind in ('configuration','visual')),configuration_revision integer not null,
 configuration_hash text not null check(configuration_hash ~ '^[a-f0-9]{64}$'),source_sha256 text not null,
 artifact_revision text not null default '',snapshot jsonb not null,
 actor_digest text not null,actor_id uuid,actor_kind text not null check(actor_kind in ('customer','guest')),
 accepted_at timestamptz not null default now(),
 unique(business_id,document_id,configuration_revision,configuration_hash,kind,artifact_revision,actor_digest),
 foreign key(document_id,business_id) references public.print_documents(id,business_id),
 foreign key(order_id,business_id) references public.print_orders(id,business_id)
);
create index document_acceptances_order on go_print_private.document_acceptances(business_id,order_id,accepted_at);
create table go_print_private.review_page_receipts (
 token_hash text primary key,business_id uuid not null,order_id uuid not null,document_id uuid not null,
 configuration_hash text not null,source_sha256 text not null,artifact_revision uuid not null,
 actor_digest text not null,page integer not null check(page between 1 and 100),expires_at timestamptz not null,
 foreign key(document_id,business_id) references public.print_documents(id,business_id),
 foreign key(order_id,business_id) references public.print_orders(id,business_id)
);
create index review_page_receipts_scope on go_print_private.review_page_receipts(business_id,order_id,document_id,expires_at);
do $$ declare t text; begin
 foreach t in array array['order_reviews','document_review_versions','document_acceptances','review_page_receipts'] loop
  execute format('alter table go_print_private.%I enable row level security',t);
  execute format('alter table go_print_private.%I force row level security',t);
  execute format('revoke all on go_print_private.%I from public,anon,authenticated,service_role',t);
  execute format('grant select,insert,update,delete on go_print_private.%I to go_print_backend',t);
  execute format('create policy backend_business_scope on go_print_private.%I for all to go_print_backend using(business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid) with check(business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid)',t);
 end loop;
end $$;
-- Acceptance events remain minimal immutable evidence, independent of file retention.
create function go_print_private.immutable_document_acceptance() returns trigger language plpgsql set search_path='' as $$begin raise exception 'Document acceptance is immutable';end$$;
revoke all on function go_print_private.immutable_document_acceptance() from public,anon,authenticated,service_role;
create trigger immutable_document_acceptance before update on go_print_private.document_acceptances for each row execute function go_print_private.immutable_document_acceptance();
commit;
