-- Phase 1.2 integrity hardening.
-- This migration keeps the original ledger/audit/attachment constraints and
-- makes the transaction contract for future ledger RPCs explicit.

begin;

-- Committed transaction IDs are stable because audit and attachment rows refer
-- to them. Financial deletion is represented only by deleted_at; block bulk
-- ledger replacement as well as individual hard deletes.
create or replace function public.reject_ledger_transaction_hard_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'ledger_transactions is soft-delete only; hard delete and truncate are prohibited.'
    using errcode = '55000';
end;
$$;

revoke all on function public.reject_ledger_transaction_hard_delete()
  from public, anon, authenticated, service_role;

create trigger trg_ledger_transactions_no_delete
before delete on public.ledger_transactions
for each row execute function public.reject_ledger_transaction_hard_delete();

create trigger trg_ledger_transactions_no_truncate
before truncate on public.ledger_transactions
for each statement execute function public.reject_ledger_transaction_hard_delete();

-- Attachment object keys use exactly:
-- <owner-uuid>/attachments/<single opaque filename>.
alter table public.attachments
  add constraint attachments_storage_path_owner_check
  check (
    storage_path like owner_id::text || '/attachments/%'
    and cardinality(string_to_array(storage_path, '/')) = 3
    and split_part(storage_path, '/', 3) not in ('', '.', '..')
  );

-- A completed backup must identify its completion time and content hash.
-- Queued/running work is not complete; terminal states must record a timestamp.
alter table public.cloud_backup_runs
  add constraint cloud_backup_runs_completion_consistent
  check (
    (status in ('queued', 'running') and completed_at is null)
    or (status in ('complete', 'failed') and completed_at is not null)
  );

alter table public.cloud_backup_runs
  add constraint cloud_backup_runs_complete_has_hash
  check (status <> 'complete' or archive_sha256 is not null);

alter table public.cloud_backup_runs
  add constraint cloud_backup_runs_complete_has_object_prefix
  check (status <> 'complete' or length(btrim(object_prefix)) > 0);

alter table public.cloud_backup_runs
  add constraint cloud_backup_runs_completion_after_creation
  check (completed_at is null or completed_at >= created_at);

-- Make each Drive state describe one coherent queue state. A pending revision
-- is never represented as idle, and retries always have a scheduled time.
alter table public.drive_sync_state
  drop constraint drive_sync_lease_consistent;

alter table public.drive_sync_state
  add constraint drive_sync_lifecycle_consistent
  check (
    (
      status = 'idle'
      and completed_revision = requested_revision
      and next_attempt_at is null
      and lease_token is null
      and lease_expires_at is null
    )
    or (
      status = 'pending'
      and completed_revision < requested_revision
      and next_attempt_at is null
      and lease_token is null
      and lease_expires_at is null
    )
    or (
      status = 'processing'
      and completed_revision < requested_revision
      and next_attempt_at is null
      and lease_token is not null
      and lease_expires_at is not null
    )
    or (
      status = 'retry_wait'
      and completed_revision < requested_revision
      and next_attempt_at is not null
      and lease_token is null
      and lease_expires_at is null
    )
    or (
      status in ('auth_required', 'failed')
      and completed_revision < requested_revision
      and next_attempt_at is null
      and lease_token is null
      and lease_expires_at is null
    )
  );

-- A mutation RPC must advance the revision exactly once in its final state-row
-- update. The trigger rejects updates that omit the increment and owns updated_at.
create or replace function public.enforce_recalculation_revision_step()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.revision <> old.revision + 1 then
    raise exception 'Each ledger mutation must advance recalculation_state.revision exactly once.'
      using errcode = '23514';
  end if;
  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;

revoke all on function public.enforce_recalculation_revision_step()
  from public, anon, authenticated, service_role;

create trigger trg_recalculation_state_revision
before update on public.recalculation_state
for each row execute function public.enforce_recalculation_revision_step();

-- Idempotently initialize the signed-in owner's two singleton rows. The owner
-- comes from the verified Auth JWT and is never accepted as a caller parameter.
create or replace function public.bootstrap_ledger_owner()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
begin
  v_owner_id := auth.uid();
  if v_owner_id is null then
    raise exception 'A signed-in owner is required to initialize the ledger.'
      using errcode = '42501';
  end if;

  insert into public.recalculation_state (owner_id)
  values (v_owner_id)
  on conflict (owner_id) do nothing;

  insert into public.app_settings (owner_id, supplier_json, business_json)
  values (
    v_owner_id,
    pg_catalog.jsonb_build_object(
      'name', '', 'code', '', 'contactPerson', '',
      'contactNumber', '', 'email', '', 'address', ''
    ),
    pg_catalog.jsonb_build_object(
      'businessName', '', 'ownerName', '',
      'contactNumber', '', 'email', ''
    )
  )
  on conflict (owner_id) do nothing;
end;
$$;

revoke all on function public.bootstrap_ledger_owner()
  from public, anon, service_role;
grant execute on function public.bootstrap_ledger_owner() to authenticated;

comment on function public.bootstrap_ledger_owner() is
  'Atomically and idempotently creates the signed-in owner’s recalculation and default settings rows.';

-- Private helper for future SECURITY DEFINER mutation RPCs. It compares the
-- expected revision and takes a row lock, holding it until the caller's
-- surrounding PostgreSQL transaction commits or rolls back. The RPC must set
-- recalculation_state.revision to new_revision exactly once before commit. The
-- helper returns sequence starts while the owner lock remains held.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create or replace function private.begin_ledger_mutation(
  p_owner_id uuid,
  p_expected_revision bigint
)
returns table (
  new_revision bigint,
  next_transaction_sequence bigint,
  next_audit_sequence bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_revision bigint;
begin
  if p_owner_id is null then
    raise exception 'A ledger owner is required.'
      using errcode = '22004';
  end if;
  if p_expected_revision is null then
    raise exception 'An expected ledger revision is required.'
      using errcode = '22004';
  end if;

  select state.revision
    into v_current_revision
    from public.recalculation_state as state
    where state.owner_id = p_owner_id
    for update;

  if not found then
    raise exception 'Owner bootstrap is required before ledger mutations.'
      using errcode = '55000';
  end if;

  if v_current_revision <> p_expected_revision then
    raise exception 'Ledger revision is stale; reload before retrying.'
      using errcode = '40001';
  end if;

  new_revision := v_current_revision + 1;

  select coalesce(max(transaction_row.sequence), 0) + 1
    into next_transaction_sequence
    from public.ledger_transactions as transaction_row
    where transaction_row.owner_id = p_owner_id;

  select coalesce(max(audit_row.sequence), 0) + 1
    into next_audit_sequence
    from public.audit_events as audit_row
    where audit_row.owner_id = p_owner_id;

  return next;
end;
$$;

revoke all on function private.begin_ledger_mutation(uuid, bigint)
  from public, anon, authenticated, service_role;

comment on function private.begin_ledger_mutation(uuid, bigint) is
  'Internal primitive for future ledger RPCs only. Must be called inside the same transaction as all row writes and audit inserts; do not expose this helper through the Data API.';

-- service_role bypasses RLS, so it must not have direct write grants that could
-- bypass the revision/audit contract. Future public SECURITY DEFINER mutation
-- RPCs will perform the writes as their owner after authenticating the caller.
revoke all on table
  public.ledger_transactions,
  public.staged_transactions,
  public.recalculation_state,
  public.attachments,
  public.audit_events,
  public.app_settings,
  public.google_drive_connections,
  public.drive_sync_state,
  public.cloud_backup_runs
from service_role;

grant select on table
  public.ledger_transactions,
  public.staged_transactions,
  public.recalculation_state,
  public.attachments,
  public.audit_events,
  public.app_settings,
  public.google_drive_connections,
  public.drive_sync_state,
  public.cloud_backup_runs
to service_role;

-- Owner policies are permissive by default. These restrictive guards make the
-- owner condition mandatory even if another broad permissive policy is added.
create policy ledger_transactions_owner_guard on public.ledger_transactions
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy staged_transactions_owner_guard on public.staged_transactions
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy recalculation_state_owner_guard on public.recalculation_state
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy attachments_owner_guard on public.attachments
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy audit_events_owner_guard on public.audit_events
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy app_settings_owner_guard on public.app_settings
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy google_drive_connections_owner_guard on public.google_drive_connections
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy drive_sync_state_owner_guard on public.drive_sync_state
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy cloud_backup_runs_owner_guard on public.cloud_backup_runs
  as restrictive for all to public
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- The existing permissive Storage policies allow the owner's upload/read/delete.
-- These restrictive guards prevent broader policies from widening this bucket,
-- and limit object names to <owner>/attachments/<single-file-name>.
create policy supplier_ledger_invoice_guard_select on storage.objects
  as restrictive for select to public
  using (
    bucket_id <> 'supplier-ledger-attachments'
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (storage.foldername(name))[2] = 'attachments'
      and array_length(storage.foldername(name), 1) = 2
    )
  );
create policy supplier_ledger_invoice_guard_insert on storage.objects
  as restrictive for insert to public
  with check (
    bucket_id <> 'supplier-ledger-attachments'
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (storage.foldername(name))[2] = 'attachments'
      and array_length(storage.foldername(name), 1) = 2
    )
  );
create policy supplier_ledger_invoice_guard_update on storage.objects
  as restrictive for update to public
  using (
    bucket_id <> 'supplier-ledger-attachments'
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (storage.foldername(name))[2] = 'attachments'
      and array_length(storage.foldername(name), 1) = 2
    )
  )
  with check (
    bucket_id <> 'supplier-ledger-attachments'
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (storage.foldername(name))[2] = 'attachments'
      and array_length(storage.foldername(name), 1) = 2
    )
  );
create policy supplier_ledger_invoice_guard_delete on storage.objects
  as restrictive for delete to public
  using (
    bucket_id <> 'supplier-ledger-attachments'
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and (storage.foldername(name))[2] = 'attachments'
      and array_length(storage.foldername(name), 1) = 2
    )
  );

commit;
