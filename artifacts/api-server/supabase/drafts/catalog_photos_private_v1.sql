-- PREPARADO, NO APLICADO. Requiere respaldo actual/restauración aislada y
-- pruebas con dos identidades antes de activar en el proyecto alojado.
-- Fotos de catálogo separadas de documentos empresariales privados.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('go-catalog-photos', 'go-catalog-photos', false, 270000, array['image/jpeg'])
on conflict (id) do nothing;

create policy catalog_photos_owner_insert on storage.objects
for insert to authenticated with check (
  bucket_id = 'go-catalog-photos'
  and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  and exists (
    select 1 from public.businesses b
    where b.id::text = split_part(name, '/', 1)
      and b.owner_id = (select auth.uid()) and b.verified = true
  )
);

-- The private bucket is readable only by its verified owner, or when an
-- active service of a published business references that exact object.
create policy catalog_photos_owner_or_published_read on storage.objects
for select to authenticated using (
  bucket_id = 'go-catalog-photos'
  and (
    exists (
      select 1 from public.businesses b
      where b.id::text = split_part(name, '/', 1)
        and b.owner_id = (select auth.uid()) and b.verified = true
    )
    or exists (
      select 1 from public.services s
      join public.businesses b on b.id = s.business_id
      where s.business_id::text = split_part(name, '/', 1)
        and s.active = true and b.verified = true and b.booking_enabled = true
        and s.ui_metadata ->> 'photoUri' = 'catalog-photo:' || name
    )
  )
);

-- No UPDATE or DELETE policy: uploaded bytes cannot be overwritten or removed
-- until references and retention have been reconciled. The UI can remove or
-- replace the reference without destroying the previous object prematurely.
