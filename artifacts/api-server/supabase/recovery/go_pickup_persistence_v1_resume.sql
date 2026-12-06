-- Forward recovery of ONLY the exact grants removed by containment.
-- NOT approved for central execution. Verify migration hash, data, RLS and server
-- version before an operator explicitly authorizes this script.
begin;
grant select,insert,update on go_pickup_private.configurations,go_pickup_private.orders,
 go_pickup_private.usuals to go_pickup_executor;
grant select,insert on go_pickup_private.receipts,go_pickup_private.outbox to go_pickup_executor;
commit;
