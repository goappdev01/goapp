-- Add category/order metadata atomically to the existing owner-checked catalog import.
-- The canonical services table and import function remain the only catalog/mutation engine.
create or replace function public.go_import_catalog_menu_services(p_business_id uuid, p_items jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_kind text;
  v_target_name text;
  v_category text;
  v_variant text;
  v_expected text;
  v_expected_price numeric;
  v_expected_description text;
  v_expected_variant text;
  v_current_price numeric;
  v_current_description text;
  v_current_variant text;
  v_existing_id uuid;
  v_result jsonb;
  v_meta jsonb;
  v_metadata_only boolean;
  v_targets uuid[] := '{}';
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses where id = p_business_id and owner_id = auth.uid() and verified = true
  ) then raise exception 'Empresa no autorizada' using errcode = '42501'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 1000 then
    raise exception 'Lista de importación inválida' using errcode = '22023'; end if;
  select bool_and(coalesce(value->>'menuMetadataOnly'='true',false)) into v_metadata_only from jsonb_array_elements(p_items);
  v_metadata_only := coalesce(v_metadata_only,false);
  if not v_metadata_only and jsonb_array_length(p_items)>40 then raise exception 'Lista de importación inválida' using errcode='22023'; end if;
  -- Same serialization order as the canonical importer. Metadata changes never write service prices/timing.
  perform 1 from public.business_settings where business_id=p_business_id for update;

  -- Lock and validate AI classification targets before the canonical import call.
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object'
      or v_item ? 'menuSectionOrder' and (case when jsonb_typeof(v_item->'menuSectionOrder')='number'
        and v_item->>'menuSectionOrder' ~ '^[0-9]{1,5}$' then (v_item->>'menuSectionOrder')::numeric > 10000 else true end)
      or v_item ? 'menuItemOrder' and (case when jsonb_typeof(v_item->'menuItemOrder')='number'
        and v_item->>'menuItemOrder' ~ '^[0-9]{1,5}$' then (v_item->>'menuItemOrder')::numeric > 10000 else true end)
      or v_item ? 'menuSourceOrder' and (case when jsonb_typeof(v_item->'menuSourceOrder')='number'
        and v_item->>'menuSourceOrder' ~ '^[0-9]{1,5}$' then (v_item->>'menuSourceOrder')::numeric > 10000 else true end)
      or v_item ? 'categoryConfirmed' and jsonb_typeof(v_item->'categoryConfirmed') <> 'boolean'
      or v_item ? 'organizeSuggestion' and jsonb_typeof(v_item->'organizeSuggestion') <> 'boolean'
      or v_item ? 'expectedCategory' and (jsonb_typeof(v_item->'expectedCategory') <> 'string' or length(v_item->>'expectedCategory') > 80) then
      raise exception 'Orden de carta inválido' using errcode = '22023';
    end if;
    v_kind := coalesce(v_item->>'kind','service');
    if v_metadata_only and (v_item->>'organizeSuggestion' is distinct from 'true'
      or v_item->>'targetId' is null or v_kind<>'product'
      or jsonb_typeof(v_item->'category') is distinct from 'string' or length(btrim(v_item->>'category')) not between 1 and 80
      or v_item ? 'manualCategoryReview' and jsonb_typeof(v_item->'manualCategoryReview')<>'boolean') then
      raise exception 'Propuesta de categoría inválida' using errcode='22023'; end if;
    if v_item->>'organizeSuggestion' = 'true' then
      if v_kind <> 'product' or nullif(v_item->>'updateName','') is null or not (v_item ? 'expectedCategory')
        or not (v_item ? 'expectedPrice') or not (v_item ? 'expectedDescription') or not (v_item ? 'expectedVariant')
        or jsonb_typeof(v_item->'expectedPrice') <> 'number' or v_item->>'expectedPrice' !~ '^\d{1,6}(\.\d{1,2})?$'
        or jsonb_typeof(v_item->'expectedDescription') <> 'string' or length(v_item->>'expectedDescription') > 1000
        or jsonb_typeof(v_item->'expectedVariant') <> 'string' or length(v_item->>'expectedVariant') > 80 then
        raise exception 'Propuesta de categoría inválida' using errcode = '22023';
      end if;
      v_target_name := btrim(v_item->>'updateName');
      v_expected := coalesce(v_item->>'expectedCategory','');
      v_expected_price := (v_item->>'expectedPrice')::numeric;
      v_expected_description := v_item->>'expectedDescription';
      v_expected_variant := v_item->>'expectedVariant';
      select id, ui_metadata->>'category', price, coalesce(ui_metadata->>'description',description,''), coalesce(ui_metadata->>'variant','')
        into v_existing_id, v_category, v_current_price, v_current_description, v_current_variant
        from public.services where business_id=p_business_id and lower(btrim(name))=lower(v_target_name)
          and coalesce(ui_metadata->>'catalogKind','service')='product'
          and (not v_metadata_only or id=(v_item->>'targetId')::uuid) and active for update;
      -- Compare the locked row with the reviewed snapshot before the canonical update can write stale values.
      if not found or coalesce(v_category,'') <> v_expected
        or v_current_price is distinct from v_expected_price
        or v_current_description is distinct from v_expected_description
        or v_current_variant is distinct from v_expected_variant
        or v_metadata_only and v_existing_id=any(v_targets)
        or v_item->>'manualCategoryReview' is distinct from 'true' and (
          coalesce((select ui_metadata->>'categoryConfirmed' from public.services where id=v_existing_id),
            case when nullif(btrim(v_category),'') is null then 'false' else 'true' end)='true') then
        raise exception 'El catálogo cambió; revisa de nuevo las categorías.' using errcode = '40001';
      end if;
      v_targets:=array_append(v_targets,v_existing_id);
    end if;
  end loop;

  -- Existing RPC performs all catalog validation, ownership checks, duplicate handling, and writes.
  if v_metadata_only then v_result:=jsonb_build_object('imported',0,'updated',jsonb_array_length(p_items),'services','[]'::jsonb);
  else v_result := public.go_import_catalog_services(p_business_id, p_items); end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_kind := coalesce(v_item->>'kind','service');
    if v_kind <> 'product' or not (v_item ? 'menuSectionOrder' or v_item ? 'menuItemOrder'
      or v_item ? 'menuSourceOrder' or v_item ? 'categoryConfirmed') then continue; end if;
    v_target_name := coalesce(nullif(btrim(v_item->>'updateName'),''),btrim(v_item->>'name'));
    v_category := coalesce(v_item->>'category','');
    v_variant := coalesce(v_item->>'variant','');

    if nullif(v_item->>'updateName','') is null then
      -- Only rows reported as newly imported by the canonical RPC receive order metadata.
      -- Existing duplicates are intentionally absent from its returned services array.
      if not exists (
        select 1 from jsonb_array_elements(coalesce(v_result->'services','[]'::jsonb)) added
          where lower(btrim(added->>'name'))=lower(v_target_name)
            and lower(coalesce(added->>'category',''))=lower(v_category)
            and lower(coalesce(added->>'variant',''))=lower(v_variant)
      ) then continue; end if;
    end if;

    select id into v_existing_id from public.services where business_id=p_business_id
      and lower(btrim(name))=lower(v_target_name) and coalesce(ui_metadata->>'catalogKind','service')='product'
      and (not v_metadata_only or id=(v_item->>'targetId')::uuid)
      and (nullif(v_item->>'updateName','') is not null or (
        lower(coalesce(ui_metadata->>'category',''))=lower(v_category)
        and lower(coalesce(ui_metadata->>'variant',''))=lower(v_variant)))
      order by id limit 1 for update;
    if not found then raise exception 'No se confirmó el orden del catálogo.' using errcode = '40001'; end if;

    v_meta := '{}'::jsonb;
    if v_metadata_only then v_meta:=jsonb_build_object('category',v_category); end if;
    if v_item ? 'menuSectionOrder' then v_meta := v_meta || jsonb_build_object('menuSectionOrder',(v_item->>'menuSectionOrder')::integer); end if;
    if v_item ? 'menuItemOrder' then v_meta := v_meta || jsonb_build_object('menuItemOrder',(v_item->>'menuItemOrder')::integer); end if;
    if v_item ? 'menuSourceOrder' then v_meta := v_meta || jsonb_build_object('menuSourceOrder',(v_item->>'menuSourceOrder')::integer); end if;
    if v_item ? 'categoryConfirmed' then v_meta := v_meta || jsonb_build_object('categoryConfirmed',(v_item->>'categoryConfirmed')::boolean); end if;
    update public.services set ui_metadata=ui_metadata || v_meta where id=v_existing_id;
  end loop;

  return v_result;
end;
$$;
revoke all on function public.go_import_catalog_menu_services(uuid, jsonb) from public, anon;
grant execute on function public.go_import_catalog_menu_services(uuid, jsonb) to authenticated;
