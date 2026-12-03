-- Production preflight for Supabase project xiyxziyjpgnqfecbhmqn.
-- Execute only through the connector targeted to that project after explicit authorization.
DO $guard$
DECLARE mismatches integer;
BEGIN
  IF current_database() <> 'postgres' OR current_user <> 'postgres'
     OR current_setting('server_version_num')::integer < 170000 THEN
    RAISE EXCEPTION 'BOOKING_PHASE_WRONG_DATABASE_OR_ROLE';
  END IF;
  IF (SELECT pg_get_userbyid(nspowner) FROM pg_namespace
      WHERE nspname = 'go_booking_timeline_private') IS DISTINCT FROM 'postgres' THEN
    RAISE EXCEPTION 'BOOKING_PHASE_SCHEMA_OWNER_CHANGED';
  END IF;
  SELECT count(*) INTO mismatches
  FROM (VALUES
    ('go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid)', '3b92ab7cdae2a8873e687119ebbec454', '{postgres=X/postgres,authenticated=X/postgres}', true),
    ('go_booking_timeline_private.availability(uuid,uuid[],timestamptz,timestamptz,uuid,integer,date,integer,boolean)', 'c5cfb2be9b6b4ff86ac87e44d02599d9', '{postgres=X/postgres,authenticated=X/postgres}', true),
    ('go_booking_timeline_private.shift(jsonb,timestamptz)', 'df36f60a9e3747aaaf057cf2659c714d', '{postgres=X/postgres}', false),
    ('go_booking_timeline_private.lock_configuration()', '9c0c3f90af4cadd9ee05d5c12a12459e', '{postgres=X/postgres}', true)
  ) AS expected(signature, definition_md5, acl, definer)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(expected.signature)
  WHERE p.oid IS NULL OR md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM expected.definition_md5
    OR pg_get_userbyid(p.proowner) IS DISTINCT FROM 'postgres'
    OR p.proacl::text IS DISTINCT FROM expected.acl
    OR p.prosecdef IS DISTINCT FROM expected.definer;
  IF mismatches <> 0 THEN RAISE EXCEPTION 'BOOKING_PHASE_BASELINE_FUNCTIONS_CHANGED'; END IF;
  SELECT count(*) INTO mismatches
  FROM (VALUES
    ('availability', 'a34bff65133a62c40d14efb74bac30e8'),
    ('bookings', '074598dca570d86afe096a661cdef0b0'),
    ('businesses', 'f736c82e15646e6ee9021fc2d087b9c7'),
    ('services', '4fb3eab8a04d9d120f321100d276c8c8'),
    ('staff', '4b6d0c664a2bfaae7cc4692f9dd763ff')
  ) AS expected(table_name, columns_md5)
  LEFT JOIN (
    SELECT c.relname AS table_name,
      md5(string_agg(a.attname || ':' || format_type(a.atttypid,a.atttypmod) || ':' ||
        a.attnotnull::text || ':' || coalesce(pg_get_expr(ad.adbin,ad.adrelid),''), ',' ORDER BY a.attnum)) AS columns_md5
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef ad ON ad.adrelid = c.oid AND ad.adnum = a.attnum
    WHERE n.nspname = 'public' AND c.relname IN ('availability','bookings','businesses','services','staff')
    GROUP BY c.relname
  ) actual USING (table_name)
  WHERE actual.columns_md5 IS DISTINCT FROM expected.columns_md5;
  IF mismatches <> 0 THEN RAISE EXCEPTION 'BOOKING_PHASE_TABLE_LAYOUT_CHANGED'; END IF;
  SELECT count(*) INTO mismatches
  FROM (VALUES
    ('availability', '86557485a034c3f2e25a50955c27932a'),
    ('businesses', '245f19450a4011e68e506baf90436ad7'),
    ('services', '44a69d85ef3247d6257a6ac23c046601'),
    ('staff', '8040a198fd6972e3041a5f9b68b634a0')
  ) AS expected(table_name, trigger_md5)
  LEFT JOIN (
    SELECT c.relname AS table_name, md5(pg_get_triggerdef(t.oid)) AS trigger_md5
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE t.tgfoid = 'go_booking_timeline_private.lock_configuration()'::regprocedure
      AND NOT t.tgisinternal AND t.tgname = 'a_go_timeline_config'
  ) actual USING (table_name)
  WHERE actual.trigger_md5 IS DISTINCT FROM expected.trigger_md5;
  IF mismatches <> 0 THEN RAISE EXCEPTION 'BOOKING_PHASE_TRIGGER_LAYOUT_CHANGED'; END IF;
  SELECT count(*) INTO mismatches FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE (n.nspname = 'public' AND p.proname IN
      ('go_booking_professional_capacity','go_booking_phase_policy_version',
       'go_booking_gap_policy_version','go_booking_day_analysis'))
     OR (n.nspname = 'go_booking_timeline_private' AND p.proname IN
      ('validate_service_timing','effective_timing','snapshot_waits','released_waits',
       'valid_ordinary_remainders','professional_capacity','valid_gap','minimum_service',
       'validate_gap_policy','available_segments','occupied','gap_start_windows',
       'gap_start_possible','gap_admission','day_analysis'));
  IF mismatches <> 0 THEN RAISE EXCEPTION 'BOOKING_PHASE_NEW_FUNCTION_COLLISION'; END IF;
END
$guard$;
