-- Non-destructive containment for the PROPOSED pickup persistence migration.
-- NOT approved for central execution. Review before any use.
-- Stop new writes while retaining orders/configuration/history/receipts and reads.
begin;
set local lock_timeout='5s';
revoke insert,update on go_pickup_private.configurations,go_pickup_private.orders,
 go_pickup_private.usuals from go_pickup_executor;
revoke insert on go_pickup_private.receipts,go_pickup_private.outbox from go_pickup_executor;
commit;
