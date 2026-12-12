begin;

-- Keep attachment moves and removals on the authenticated user's client.
-- Electron must never need a Supabase service-role key in the packaged app.
drop policy if exists "invoice_attachments_update" on storage.objects;
create policy "invoice_attachments_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'invoice-attachments'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]+/([0-9a-f-]+|pending)/[0-9a-f-]+\.(jpg|png|webp|pdf)$'
    and (
      (storage.foldername(name))[2] = 'pending'
      or exists (
        select 1
        from public.transactions t
        where t.owner_id = auth.uid()
          and t.id::text = (storage.foldername(name))[2]
      )
    )
  )
  with check (
    bucket_id = 'invoice-attachments'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]+/([0-9a-f-]+|pending)/[0-9a-f-]+\.(jpg|png|webp|pdf)$'
    and (
      (storage.foldername(name))[2] = 'pending'
      or exists (
        select 1
        from public.transactions t
        where t.owner_id = auth.uid()
          and t.id::text = (storage.foldername(name))[2]
      )
    )
  );

drop policy if exists "invoice_attachments_delete" on storage.objects;
create policy "invoice_attachments_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'invoice-attachments'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]+/([0-9a-f-]+|pending)/[0-9a-f-]+\.(jpg|png|webp|pdf)$'
    and (
      (storage.foldername(name))[2] = 'pending'
      or exists (
        select 1
        from public.transactions t
        where t.owner_id = auth.uid()
          and t.id::text = (storage.foldername(name))[2]
      )
    )
  );

commit;
