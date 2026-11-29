-- Additive guard: reject incomplete or nonnumeric 3D anchors before they become durable records.
create function public.go_space_valid_anchor(a jsonb) returns boolean
language sql immutable set search_path='' as $$
  select pg_catalog.jsonb_typeof(a)='object'
    and length(coalesce(a->>'surfaceId','')) between 1 and 120
    and pg_catalog.jsonb_typeof(a->'point')='object'
    and pg_catalog.jsonb_typeof(a->'normal')='object'
    and pg_catalog.jsonb_typeof(a->'camera')='object'
    and pg_catalog.jsonb_typeof(a->'camera'->'position')='object'
    and pg_catalog.jsonb_typeof(a->'camera'->'yaw')='number'
    and pg_catalog.jsonb_typeof(a->'camera'->'pitch')='number'
    and (select pg_catalog.bool_and(pg_catalog.jsonb_typeof(v)='number' and
      abs((v#>>'{}')::numeric)<1000000) from pg_catalog.jsonb_each(
        pg_catalog.jsonb_build_object(
          'px',a->'point'->'x','py',a->'point'->'y','pz',a->'point'->'z',
          'nx',a->'normal'->'x','ny',a->'normal'->'y','nz',a->'normal'->'z',
          'cx',a->'camera'->'position'->'x','cy',a->'camera'->'position'->'y',
          'cz',a->'camera'->'position'->'z','yaw',a->'camera'->'yaw',
          'pitch',a->'camera'->'pitch')) as coordinates(k,v));
$$;
revoke all on function public.go_space_valid_anchor(jsonb) from public,anon;
grant execute on function public.go_space_valid_anchor(jsonb) to authenticated;
alter table public.go_space_incidents add constraint go_space_incidents_anchor_shape
  check (public.go_space_valid_anchor(anchor) is true);
