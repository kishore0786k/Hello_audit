-- Supplier Ledger Phase 1 database foundation.
-- This migration creates schema/security only. It does not import SQLite data.

begin;

create table public.ledger_transactions (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete restrict,
  sequence bigint not null check (sequence > 0),
  tx_date date not null,
  created_at timestamptz not null,
  updated_at timestamptz not null default now(),
  description text not null default '',
  invoice_reference text,
  billed_paise bigint not null
    check (billed_paise >= 0 and billed_paise <= 10000000000),
  paid_paise bigint not null
    check (paid_paise >= 0 and paid_paise <= 10000000000),
  deleted_at timestamptz,
  last_verified_resulting_paise bigint,
  inclusion_status text not null default 'included'
    check (inclusion_status in ('included', 'excluded_reference')),
  restored_at timestamptz,
  version bigint not null default 1 check (version > 0),
  constraint ledger_transactions_nonzero_amount
    check (billed_paise > 0 or paid_paise > 0),
  constraint ledger_transactions_owner_id_unique unique (owner_id, id),
  constraint ledger_transactions_owner_sequence_unique unique (owner_id, sequence)
);

comment on column public.ledger_transactions.version is
  'Optimistic concurrency token. Mutations must compare the expected version and reject stale writes.';
comment on column public.ledger_transactions.updated_at is
  'Exact timestamp of the last committed transaction-row update; added for cloud exports.';

create table public.staged_transactions (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete restrict,
  sequence bigint not null check (sequence > 0),
  tx_date date not null,
  created_at timestamptz not null,
  description text not null default '',
  invoice_reference text,
  billed_paise bigint not null
    check (billed_paise >= 0 and billed_paise <= 10000000000),
  paid_paise bigint not null
    check (paid_paise >= 0 and paid_paise <= 10000000000),
  deleted_at timestamptz,
  last_verified_resulting_paise bigint,
  inclusion_status text not null default 'included'
    check (inclusion_status in ('included', 'excluded_reference')),
  restored_at timestamptz,
  constraint staged_transactions_nonzero_amount
    check (billed_paise > 0 or paid_paise > 0),
  constraint staged_transactions_owner_id_unique unique (owner_id, id),
  constraint staged_transactions_owner_sequence_unique unique (owner_id, sequence),
  constraint staged_transactions_verified_row_fk
    foreign key (owner_id, id)
    references public.ledger_transactions (owner_id, id)
    on delete cascade
);

create table public.recalculation_state (
  owner_id uuid primary key references auth.users (id) on delete restrict,
  id smallint not null default 1 check (id = 1),
  pending boolean not null default false,
  pending_from_date date,
  pending_edited_ids_json jsonb not null default '[]'::jsonb
    check (jsonb_typeof(pending_edited_ids_json) = 'array'),
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  constraint recalculation_state_pending_date_consistent
    check ((pending and pending_from_date is not null)
        or (not pending and pending_from_date is null))
);

comment on column public.recalculation_state.revision is
  'Per-owner ledger revision. Mutation RPCs must lock this row, compare the expected revision, then increment it in the same transaction.';

create table public.attachments (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete restrict,
  transaction_id text not null,
  filename text not null,
  mime_type text not null
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  -- This is an opaque key inside the private Storage bucket, never a filesystem path.
  storage_path text not null,
  created_at timestamptz not null,
  constraint attachments_owner_id_unique unique (owner_id, id),
  constraint attachments_transaction_fk
    foreign key (owner_id, transaction_id)
    references public.ledger_transactions (owner_id, id)
    on delete restrict
);

create table public.audit_events (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete restrict,
  sequence bigint not null check (sequence > 0),
  subject_kind text not null default 'transaction'
    check (subject_kind in ('transaction', 'ledger')),
  transaction_id text,
  event_type text not null check (event_type in (
    'transaction_created',
    'transaction_updated',
    'transaction_deleted',
    'transaction_restored',
    'transaction_included_in_balance',
    'transaction_restored_reference_only',
    'balance_recalculation_completed',
    'invoice_attachment_added',
    'invoice_attachment_removed'
  )),
  timestamp timestamptz not null,
  transaction_description text not null default '',
  invoice_reference text,
  attachment_id text,
  attachment_filename text,
  changes_json jsonb not null default '[]'::jsonb
    check (jsonb_typeof(changes_json) = 'array'),
  summary_note text,
  constraint audit_events_owner_id_unique unique (owner_id, id),
  constraint audit_events_owner_sequence_unique unique (owner_id, sequence),
  constraint audit_events_subject_consistent check (
    (subject_kind = 'transaction' and transaction_id is not null)
    or (subject_kind = 'ledger' and transaction_id is null)
  ),
  constraint audit_events_transaction_fk
    foreign key (owner_id, transaction_id)
    references public.ledger_transactions (owner_id, id)
    on delete restrict
);

comment on column public.audit_events.attachment_id is
  'Historical attachment identifier snapshot; intentionally has no FK because attachment metadata can be removed while its audit event remains.';

create table public.app_settings (
  owner_id uuid primary key references auth.users (id) on delete restrict,
  id smallint not null default 1 check (id = 1),
  updated_at timestamptz not null default now(),
  date_format text not null default 'DD MMM YYYY'
    check (date_format in ('DD MMM YYYY', 'DD-MM-YYYY', 'YYYY-MM-DD')),
  time_zone text not null default 'Asia/Kolkata',
  currency text not null default 'INR',
  theme text not null default 'light' check (theme in ('light', 'dark')),
  supplier_json jsonb not null check (jsonb_typeof(supplier_json) = 'object'),
  business_json jsonb not null check (jsonb_typeof(business_json) = 'object')
);

create table public.google_drive_connections (
  owner_id uuid primary key references auth.users (id) on delete restrict,
  google_account_id text not null,
  google_email text not null,
  refresh_token_ciphertext bytea not null check (octet_length(refresh_token_ciphertext) > 0),
  refresh_token_nonce bytea not null check (octet_length(refresh_token_nonce) = 12),
  refresh_token_auth_tag bytea not null check (octet_length(refresh_token_auth_tag) = 16),
  encryption_key_version smallint not null check (encryption_key_version > 0),
  scopes text[] not null default '{}',
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.google_drive_connections is
  'Refresh tokens must be application-encrypted before insert. Authenticated clients receive no SELECT privilege on token or provider identifiers.';

create table public.drive_sync_state (
  owner_id uuid primary key references auth.users (id) on delete restrict,
  requested_revision bigint not null default 0 check (requested_revision >= 0),
  completed_revision bigint not null default 0 check (completed_revision >= 0),
  status text not null default 'idle'
    check (status in ('idle', 'pending', 'processing', 'retry_wait', 'auth_required', 'failed')),
  retry_count integer not null default 0 check (retry_count >= 0),
  next_attempt_at timestamptz,
  lease_token uuid,
  lease_expires_at timestamptz,
  drive_file_id text,
  drive_folder_id text,
  last_success_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint drive_sync_revision_order check (completed_revision <= requested_revision),
  constraint drive_sync_lease_consistent check (
    (status = 'processing' and lease_token is not null and lease_expires_at is not null)
    or (status <> 'processing' and lease_token is null and lease_expires_at is null)
  )
);

create table public.cloud_backup_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'complete', 'failed')),
  snapshot_revision bigint not null check (snapshot_revision >= 0),
  format_version smallint not null default 1 check (format_version > 0),
  object_prefix text not null,
  archive_sha256 text check (archive_sha256 is null or archive_sha256 ~ '^[0-9a-f]{64}$'),
  transaction_count integer not null default 0 check (transaction_count >= 0),
  audit_event_count integer not null default 0 check (audit_event_count >= 0),
  attachment_count integer not null default 0 check (attachment_count >= 0),
  last_error_code text
);

create index idx_ledger_transactions_chronological
  on public.ledger_transactions (owner_id, tx_date asc, created_at asc, sequence asc);
create index idx_staged_transactions_chronological
  on public.staged_transactions (owner_id, tx_date asc, created_at asc, sequence asc);
create index idx_attachments_owner_transaction
  on public.attachments (owner_id, transaction_id, created_at asc);
create index idx_audit_events_owner_sequence
  on public.audit_events (owner_id, sequence desc);
create index idx_drive_sync_due
  on public.drive_sync_state (next_attempt_at, updated_at)
  where status in ('pending', 'retry_wait');
create index idx_cloud_backup_runs_owner_created
  on public.cloud_backup_runs (owner_id, created_at desc);

create or replace function public.touch_ledger_transaction_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;

revoke all on function public.touch_ledger_transaction_version() from public, anon, authenticated;

create trigger trg_ledger_transactions_version
before update on public.ledger_transactions
for each row execute function public.touch_ledger_transaction_version();

create or replace function public.reject_audit_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_events is append-only; UPDATE, DELETE and TRUNCATE are prohibited.'
    using errcode = '55000';
end;
$$;

revoke all on function public.reject_audit_event_mutation() from public, anon, authenticated;

create trigger trg_audit_events_no_update_delete
before update or delete on public.audit_events
for each row execute function public.reject_audit_event_mutation();

create trigger trg_audit_events_no_truncate
before truncate on public.audit_events
for each statement execute function public.reject_audit_event_mutation();

-- RLS is enabled on every owner-scoped application table. Direct client writes
-- are intentionally withheld until audited transactional RPCs are introduced.
alter table public.ledger_transactions enable row level security;
alter table public.staged_transactions enable row level security;
alter table public.recalculation_state enable row level security;
alter table public.attachments enable row level security;
alter table public.audit_events enable row level security;
alter table public.app_settings enable row level security;
alter table public.google_drive_connections enable row level security;
alter table public.drive_sync_state enable row level security;
alter table public.cloud_backup_runs enable row level security;

create policy ledger_transactions_select_owner on public.ledger_transactions
  for select to authenticated using (owner_id = (select auth.uid()));
create policy staged_transactions_select_owner on public.staged_transactions
  for select to authenticated using (owner_id = (select auth.uid()));
create policy recalculation_state_select_owner on public.recalculation_state
  for select to authenticated using (owner_id = (select auth.uid()));
create policy attachments_select_owner on public.attachments
  for select to authenticated using (owner_id = (select auth.uid()));
create policy audit_events_select_owner on public.audit_events
  for select to authenticated using (owner_id = (select auth.uid()));
create policy app_settings_select_owner on public.app_settings
  for select to authenticated using (owner_id = (select auth.uid()));
create policy google_drive_connections_select_owner on public.google_drive_connections
  for select to authenticated using (owner_id = (select auth.uid()));
create policy drive_sync_state_select_owner on public.drive_sync_state
  for select to authenticated using (owner_id = (select auth.uid()));
create policy cloud_backup_runs_select_owner on public.cloud_backup_runs
  for select to authenticated using (owner_id = (select auth.uid()));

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
from public, anon, authenticated;

-- Read-only access is limited to authenticated users and their own rows.
grant select on public.ledger_transactions to authenticated;
grant select on public.staged_transactions to authenticated;
grant select on public.recalculation_state to authenticated;
grant select (
  id, owner_id, transaction_id, filename, mime_type, size_bytes, created_at
) on public.attachments to authenticated;
grant select on public.audit_events to authenticated;
grant select on public.app_settings to authenticated;
grant select (
  owner_id, google_email, connected_at, updated_at
) on public.google_drive_connections to authenticated;
grant select (
  owner_id, status, last_success_at, last_error_code, updated_at
) on public.drive_sync_state to authenticated;
grant select (
  owner_id, created_at, completed_at, status,
  transaction_count, audit_event_count, attachment_count
) on public.cloud_backup_runs to authenticated;

grant all privileges on table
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

-- Private invoice image bucket. Object names must start with the authenticated
-- owner's UUID, e.g. <owner-uuid>/attachments/<opaque-file-name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'supplier-ledger-attachments',
  'supplier-ledger-attachments',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Supabase owns storage.objects and enables its RLS. Do not alter this managed table.

create policy supplier_ledger_invoice_owner_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'supplier-ledger-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy supplier_ledger_invoice_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'supplier-ledger-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy supplier_ledger_invoice_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'supplier-ledger-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'supplier-ledger-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy supplier_ledger_invoice_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'supplier-ledger-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
