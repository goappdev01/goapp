-- Production rollback preflight for Supabase project xiyxziyjpgnqfecbhmqn.
-- Execute only through the connector targeted to that project after explicit authorization.
-- A booking written with phase policy version 1 needs a separate compatibility decision.
DO $guard$
DECLARE function_count integer; function_digest text;
BEGIN
  IF current_database() <> 'postgres' OR current_user <> 'postgres' THEN
    RAISE EXCEPTION 'BOOKING_PHASE_WRONG_DATABASE_OR_ROLE';
  END IF;
  IF md5(pg_get_functiondef('go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid)'::regprocedure)) <> '51355ffd2ebd5713712868fe81e39b47'
    OR md5(pg_get_functiondef('go_booking_timeline_private.availability(uuid,uuid[],timestamptz,timestamptz,uuid,integer,date,integer,boolean)'::regprocedure)) <> '716eb053fd827b18fb75ce18dbd1e412'
    OR md5(pg_get_functiondef('go_booking_timeline_private.shift(jsonb,timestamptz)'::regprocedure)) <> 'a0a7906a6c422306c28127a4daf9b71d'
    OR md5(pg_get_functiondef('go_booking_timeline_private.lock_configuration()'::regprocedure)) <> 'a5763fc5f7e580fd3e18933d687ed770' THEN
    RAISE EXCEPTION 'BOOKING_PHASE_MIGRATED_FUNCTIONS_CHANGED';
  END IF;
  SELECT count(*), md5(string_agg(n.nspname || '.' || p.proname || ':' ||
      md5(pg_get_functiondef(p.oid)), ',' ORDER BY n.nspname,p.proname))
  INTO function_count, function_digest
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE (n.nspname = 'public' AND p.proname IN
      ('go_booking_professional_capacity','go_booking_phase_policy_version',
       'go_booking_gap_policy_version','go_booking_day_analysis'))
     OR (n.nspname = 'go_booking_timeline_private' AND p.proname IN
      ('validate_service_timing','effective_timing','snapshot_waits','released_waits',
       'valid_ordinary_remainders','professional_capacity','valid_gap','minimum_service',
       'validate_gap_policy','available_segments','occupied','gap_start_windows',
       'gap_start_possible','gap_admission','day_analysis'));
  IF function_count <> 19 OR function_digest <> 'c375f1d204e0db6cadbcec09640da0b5' THEN
    RAISE EXCEPTION 'BOOKING_PHASE_NEW_FUNCTIONS_CHANGED';
  END IF;
  IF public.go_booking_gap_policy_version() <> 1 OR public.go_booking_phase_policy_version() <> 1 THEN
    RAISE EXCEPTION 'BOOKING_PHASE_POLICY_NOT_ACTIVE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings
      WHERE timing_snapshot ->> 'phasePolicyVersion' = '1') THEN
    RAISE EXCEPTION 'BOOKING_PHASE_POST_MIGRATION_BOOKINGS_REQUIRE_REVIEW';
  END IF;
END
$guard$;
