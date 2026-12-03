\set ON_ERROR_STOP on
-- LOCAL TEST ONLY: cloned, empty schema database in a network-isolated container.
DO $$ BEGIN
  IF current_database() <> 'goapp_phase_prod_guard_20261115' THEN
    RAISE EXCEPTION 'LOCAL_ONLY';
  END IF;
END $$;
ALTER SCHEMA go_booking_timeline_private OWNER TO postgres;
ALTER FUNCTION go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid) OWNER TO postgres;
ALTER FUNCTION go_booking_timeline_private.availability(uuid,uuid[],timestamptz,timestamptz,uuid,integer,date,integer,boolean) OWNER TO postgres;
ALTER FUNCTION go_booking_timeline_private.shift(jsonb,timestamptz) OWNER TO postgres;
ALTER FUNCTION go_booking_timeline_private.lock_configuration() OWNER TO postgres;
SET ROLE postgres;
REVOKE ALL ON FUNCTION go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid),
  go_booking_timeline_private.availability(uuid,uuid[],timestamptz,timestamptz,uuid,integer,date,integer,boolean),
  go_booking_timeline_private.shift(jsonb,timestamptz),
  go_booking_timeline_private.lock_configuration()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid),
  go_booking_timeline_private.availability(uuid,uuid[],timestamptz,timestamptz,uuid,integer,date,integer,boolean)
  TO authenticated;
RESET ROLE;
