-- Make school-assets private and restrict reads to same-school authenticated users.
-- Also backfill public URLs stored in the database to object paths.

-- 1) Bucket private. Guarded because a local test database may not recreate the
-- storage schema (the Supabase project always has it).
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'buckets'
  ) then
    update storage.buckets set public = false where id = 'school-assets';
  end if;
end $$;

-- 2) Remove the public read policy and add a school-scoped read policy.
-- school-assets objects are stored as: {schoolId}/... (staff avatars use the
-- user's own id as the first folder).
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'storage' and table_name = 'objects'
  ) then
    execute $ddl$
      drop policy if exists school_assets_public_read on storage.objects
    $ddl$;
    execute $ddl$
      drop policy if exists school_assets_school_read on storage.objects
    $ddl$;
    execute $ddl$
      create policy school_assets_school_read
        on storage.objects for select to authenticated
        using (
          bucket_id = 'school-assets'
          and (
            exists (
              select 1
              from public.school_members sm
              where sm.user_id = auth.uid()
                and sm.status = 'active'
                and sm.school_id::text = (storage.foldername(name))[1]
            )
            -- Staff avatars are stored under the user's own id (legacy path).
            or (storage.foldername(name))[1] = auth.uid()::text
          )
        )
    $ddl$;
  end if;
end $$;

-- Existing school-scoped write policies are kept unchanged.

-- 3) Backfill stored public/signed URLs to object paths.
-- Read-only report (how many rows change):
-- select 'notices' as table_name, count(*) as rows_with_public_url
-- from public.notices where attachment_url like '%/storage/v1/object/public/school-assets/%'
-- union all
-- select 'schools', count(*) from public.schools
-- where headmaster_signature_url like '%/storage/v1/object/public/school-assets/%';

update public.notices
set attachment_url = regexp_replace(
      attachment_url,
      '^.*?/storage/v1/object/(?:public|sign)/school-assets/',
      ''
    )
where attachment_url like '%/storage/v1/object/public/school-assets/%'
   or attachment_url like '%/storage/v1/object/sign/school-assets/%';

update public.schools
set headmaster_signature_url = regexp_replace(
      headmaster_signature_url,
      '^.*?/storage/v1/object/(?:public|sign)/school-assets/',
      ''
    )
where headmaster_signature_url like '%/storage/v1/object/public/school-assets/%'
   or headmaster_signature_url like '%/storage/v1/object/sign/school-assets/%';
