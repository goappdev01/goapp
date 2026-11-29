-- Same private ADMIN capture policy, now accepts iPhone MOV as a source.
-- The API verifies and converts it to H.264 MP4 before any KIRI submission.
alter policy go_space_reconstruction_jobs_insert
  on public.go_space_reconstruction_jobs
  with check (owner_id = (select auth.uid()) and public.go_space_can_write(space_id)
    and exists (select 1 from public.go_spaces s where s.id = space_id
      and s.kind = 'demo' and not s.published and s.business_id is null)
    and exists (select 1 from public.go_space_media m
      where m.space_id = go_space_reconstruction_jobs.space_id
      and m.id = go_space_reconstruction_jobs.source_media_id
      and m.kind = 'video' and m.phase is null
      and m.mime_type in ('video/mp4', 'video/quicktime')
      and m.metadata->>'usage' = 'capture'));
