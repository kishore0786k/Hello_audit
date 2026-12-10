begin;

create extension if not exists pgtap with schema extensions;

select plan(99);

-- Test-only Auth identities and rows. The entire file rolls back at the end.
insert into auth.users (id, email)
values
  ('10000000-0000-4000-8000-000000000001', 'ledger-owner-a@test.invalid'),
  ('10000000-0000-4000-8000-000000000002', 'ledger-owner-b@test.invalid'),
  ('10000000-0000-4000-8000-000000000003', 'ledger-owner-c@test.invalid');

insert into public.ledger_transactions (
  id, owner_id, sequence, tx_date, created_at, description,
  billed_paise, paid_paise, inclusion_status
)
values
  ('test-tx-a-1', '10000000-0000-4000-8000-000000000001', 1,
   '2026-01-01', '2026-01-01 09:00:00+00', 'Opening bill', 1000, 0, 'included'),
  ('test-tx-a-2', '10000000-0000-4000-8000-000000000001', 2,
   '2026-01-01', '2026-01-01 09:00:00+00', 'Part payment', 0, 500, 'included'),
  ('test-tx-a-deleted', '10000000-0000-4000-8000-000000000001', 3,
   '2026-01-02', '2026-01-02 09:00:00+00', 'Deleted bill', 900000, 0, 'included'),
  ('test-tx-a-reference', '10000000-0000-4000-8000-000000000001', 4,
   '2026-01-03', '2026-01-03 09:00:00+00', 'Reference only', 800000, 0, 'excluded_reference'),
  ('test-tx-b-1', '10000000-0000-4000-8000-000000000002', 1,
   '2026-01-01', '2026-01-01 09:00:00+00', 'Owner B bill', 250, 0, 'included');

update public.ledger_transactions
set deleted_at = '2026-01-04 09:00:00+00'
where id = 'test-tx-a-deleted';

insert into public.staged_transactions (
  id, owner_id, sequence, tx_date, created_at, description,
  billed_paise, paid_paise, inclusion_status
)
values
  ('test-tx-a-1', '10000000-0000-4000-8000-000000000001', 1,
   '2026-01-01', '2026-01-01 09:00:00+00',
   'Proposed bill', 9000, 0, 'included'),
  ('test-tx-b-1', '10000000-0000-4000-8000-000000000002', 1,
   '2026-01-01', '2026-01-01 09:00:00+00',
   'Owner B proposed bill', 250, 0, 'included');

insert into public.recalculation_state (
  owner_id, id, pending, pending_from_date, pending_edited_ids_json, revision
)
values
  ('10000000-0000-4000-8000-000000000001', 1, true, '2026-01-01', '["test-tx-a-1"]', 1),
  ('10000000-0000-4000-8000-000000000002', 1, false, null, '[]', 0);

insert into public.attachments (
  id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at
)
values
  ('test-att-a', '10000000-0000-4000-8000-000000000001', 'test-tx-a-1',
   'invoice-a.png', 'image/png', 100, '10000000-0000-4000-8000-000000000001/attachments/invoice-a.png', now()),
  ('test-att-b', '10000000-0000-4000-8000-000000000002', 'test-tx-b-1',
   'invoice-b.png', 'image/png', 100, '10000000-0000-4000-8000-000000000002/attachments/invoice-b.png', now());

insert into public.audit_events (
  id, owner_id, sequence, subject_kind, transaction_id, event_type, timestamp,
  transaction_description, changes_json
)
values
  ('test-audit-a', '10000000-0000-4000-8000-000000000001', 1,
   'transaction', 'test-tx-a-1', 'transaction_created', now(), 'Opening bill', '[]'),
  ('test-audit-b', '10000000-0000-4000-8000-000000000002', 1,
   'transaction', 'test-tx-b-1', 'transaction_created', now(), 'Owner B bill', '[]');

insert into public.app_settings (owner_id, id, supplier_json, business_json)
values
  ('10000000-0000-4000-8000-000000000001', 1, '{"name":"Owner A"}', '{}'),
  ('10000000-0000-4000-8000-000000000002', 1, '{"name":"Owner B"}', '{}');

insert into public.google_drive_connections (
  owner_id, google_account_id, google_email, refresh_token_ciphertext,
  refresh_token_nonce, refresh_token_auth_tag, encryption_key_version
)
values
  ('10000000-0000-4000-8000-000000000001', 'account-a', 'a@example.test',
   decode('01', 'hex'), decode('000000000000000000000000', 'hex'),
   decode('00000000000000000000000000000000', 'hex'), 1),
  ('10000000-0000-4000-8000-000000000002', 'account-b', 'b@example.test',
   decode('02', 'hex'), decode('000000000000000000000000', 'hex'),
   decode('00000000000000000000000000000000', 'hex'), 1);

insert into public.drive_sync_state (owner_id, status)
values
  ('10000000-0000-4000-8000-000000000001', 'idle'),
  ('10000000-0000-4000-8000-000000000002', 'idle');

insert into public.cloud_backup_runs (
  owner_id, status, completed_at, snapshot_revision, object_prefix,
  archive_sha256, transaction_count, audit_event_count, attachment_count
)
values
  ('10000000-0000-4000-8000-000000000001', 'complete', now(), 1, 'owner-a/backups/test', repeat('a', 64), 4, 1, 1),
  ('10000000-0000-4000-8000-000000000002', 'complete', now(), 0, 'owner-b/backups/test', repeat('b', 64), 1, 1, 1);

-- Adversarial test policies: owner guards must continue to isolate rows even
-- when an overly broad permissive policy is present on any owner table.
create policy phase1_test_broad_transactions on public.ledger_transactions
  for select to authenticated using (true);
create policy phase1_test_broad_staged on public.staged_transactions
  for select to authenticated using (true);
create policy phase1_test_broad_recalculation on public.recalculation_state
  for select to authenticated using (true);
create policy phase1_test_broad_attachments on public.attachments
  for select to authenticated using (true);
create policy phase1_test_broad_audit on public.audit_events
  for select to authenticated using (true);
create policy phase1_test_broad_settings on public.app_settings
  for select to authenticated using (true);
create policy phase1_test_broad_google on public.google_drive_connections
  for select to authenticated using (true);
create policy phase1_test_broad_drive_sync on public.drive_sync_state
  for select to authenticated using (true);
create policy phase1_test_broad_backups on public.cloud_backup_runs
  for select to authenticated using (true);

-- A broad storage policy is also installed for the test transaction. The
-- restrictive bucket guards must remain in place alongside it.
create policy phase1_test_broad_storage_read on storage.objects
  for select to authenticated
  using (bucket_id = 'supplier-ledger-attachments');

select has_table('public', 'ledger_transactions', 'ledger_transactions exists');
select has_table('public', 'staged_transactions', 'staged_transactions exists');
select has_table('public', 'recalculation_state', 'recalculation_state exists');
select has_table('public', 'attachments', 'attachments exists');
select has_table('public', 'audit_events', 'audit_events exists');
select has_table('public', 'app_settings', 'app_settings exists');
select has_table('public', 'google_drive_connections', 'google_drive_connections exists');
select has_table('public', 'drive_sync_state', 'drive_sync_state exists');
select has_table('public', 'cloud_backup_runs', 'cloud_backup_runs exists');

select has_index('public', 'ledger_transactions', 'idx_ledger_transactions_chronological', 'chronological ledger index exists');
select has_index('public', 'staged_transactions', 'idx_staged_transactions_chronological', 'chronological staged index exists');
select has_index('public', 'attachments', 'idx_attachments_owner_transaction', 'attachment owner/transaction index exists');
select has_index('public', 'audit_events', 'idx_audit_events_owner_sequence', 'audit sequence index exists');
select has_index('public', 'drive_sync_state', 'idx_drive_sync_due', 'retry queue index exists');
select has_index('public', 'cloud_backup_runs', 'idx_cloud_backup_runs_owner_created', 'cloud backup history index exists');

select has_column('public', 'ledger_transactions', 'updated_at', 'committed update timestamp exists');
select has_column('public', 'ledger_transactions', 'version', 'optimistic concurrency version exists');
select has_column('public', 'recalculation_state', 'revision', 'per-ledger revision exists');
select has_column('public', 'app_settings', 'updated_at', 'settings update timestamp exists');

select is(
  (select count(*)::integer from pg_policies
   where schemaname = 'public'
     and tablename = any(array[
       'ledger_transactions', 'staged_transactions', 'recalculation_state',
       'attachments', 'audit_events', 'app_settings', 'google_drive_connections',
       'drive_sync_state', 'cloud_backup_runs'
     ])
     and policyname like '%_select_owner'),
  9,
  'all owner-scoped tables have owner SELECT policies'
);
select is(
  (select count(*)::integer
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = any(array[
       'ledger_transactions', 'staged_transactions', 'recalculation_state',
       'attachments', 'audit_events', 'app_settings', 'google_drive_connections',
       'drive_sync_state', 'cloud_backup_runs'
     ])
     and c.relrowsecurity),
  9,
  'RLS is enabled on all nine owner-scoped tables'
);
select is(
  (select count(*)::integer from pg_policies
   where schemaname = 'public'
     and tablename = any(array[
       'ledger_transactions', 'staged_transactions', 'recalculation_state',
       'attachments', 'audit_events', 'app_settings', 'google_drive_connections',
       'drive_sync_state', 'cloud_backup_runs'
     ])
     and policyname like '%_owner_guard'
     and permissive = 'RESTRICTIVE'),
  9,
  'all owner tables have restrictive ownership guards'
);
select ok(
  (select c.relrowsecurity
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'storage' and c.relname = 'objects'),
  'Supabase Storage object RLS is enabled'
);
select is(
  (select count(*)::integer from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and permissive = 'PERMISSIVE'
     and (roles @> array['anon']::name[] or roles @> array['public']::name[])
     and coalesce(qual, '') || coalesce(with_check, '') like '%supplier-ledger-attachments%'),
  0,
  'anonymous/public have no permissive invoice-bucket Storage policy'
);

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select is(
  (select count(*)::integer from (
    select owner_id from public.ledger_transactions where id in ('test-tx-a-1', 'test-tx-a-2', 'test-tx-a-deleted', 'test-tx-a-reference')
    union all select owner_id from public.staged_transactions where id = 'test-tx-a-1'
    union all select owner_id from public.recalculation_state where owner_id = '10000000-0000-4000-8000-000000000001'
    union all select owner_id from public.attachments where id = 'test-att-a'
    union all select owner_id from public.audit_events where id = 'test-audit-a'
    union all select owner_id from public.app_settings where owner_id = '10000000-0000-4000-8000-000000000001'
    union all select owner_id from public.google_drive_connections where owner_id = '10000000-0000-4000-8000-000000000001'
    union all select owner_id from public.drive_sync_state where owner_id = '10000000-0000-4000-8000-000000000001'
    union all select owner_id from public.cloud_backup_runs where owner_id = '10000000-0000-4000-8000-000000000001'
  ) own_rows),
  12,
  'owner A can read only its own rows across the nine tables'
);

select is(
  (select count(*)::integer from (
    select owner_id from public.ledger_transactions where id = 'test-tx-b-1'
    union all select owner_id from public.staged_transactions where id = 'test-tx-b-1'
    union all select owner_id from public.recalculation_state where owner_id = '10000000-0000-4000-8000-000000000002'
    union all select owner_id from public.attachments where id = 'test-att-b'
    union all select owner_id from public.audit_events where id = 'test-audit-b'
    union all select owner_id from public.app_settings where owner_id = '10000000-0000-4000-8000-000000000002'
    union all select owner_id from public.google_drive_connections where owner_id = '10000000-0000-4000-8000-000000000002'
    union all select owner_id from public.drive_sync_state where owner_id = '10000000-0000-4000-8000-000000000002'
    union all select owner_id from public.cloud_backup_runs where owner_id = '10000000-0000-4000-8000-000000000002'
  ) other_rows),
  0,
  'owner A cannot see owner B rows across the nine tables'
);

select throws_ok(
  $$select refresh_token_ciphertext from public.google_drive_connections$$,
  '42501', null,
  'authenticated users cannot read Google refresh-token ciphertext'
);
select throws_ok(
  $$select storage_path from public.attachments$$,
  '42501', null,
  'authenticated users cannot read internal Storage object paths'
);

select ok(
  not has_table_privilege('authenticated', 'public.ledger_transactions', 'INSERT')
  and not has_table_privilege('authenticated', 'public.ledger_transactions', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.ledger_transactions', 'DELETE')
  and not has_table_privilege('authenticated', 'public.staged_transactions', 'INSERT')
  and not has_table_privilege('authenticated', 'public.staged_transactions', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.staged_transactions', 'DELETE')
  and not has_table_privilege('authenticated', 'public.recalculation_state', 'INSERT')
  and not has_table_privilege('authenticated', 'public.recalculation_state', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.recalculation_state', 'DELETE')
  and not has_table_privilege('authenticated', 'public.attachments', 'INSERT')
  and not has_table_privilege('authenticated', 'public.attachments', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.attachments', 'DELETE')
  and not has_table_privilege('authenticated', 'public.audit_events', 'INSERT')
  and not has_table_privilege('authenticated', 'public.audit_events', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.audit_events', 'DELETE')
  and not has_table_privilege('authenticated', 'public.app_settings', 'INSERT')
  and not has_table_privilege('authenticated', 'public.app_settings', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.app_settings', 'DELETE')
  and not has_table_privilege('authenticated', 'public.google_drive_connections', 'INSERT')
  and not has_table_privilege('authenticated', 'public.google_drive_connections', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.google_drive_connections', 'DELETE')
  and not has_table_privilege('authenticated', 'public.drive_sync_state', 'INSERT')
  and not has_table_privilege('authenticated', 'public.drive_sync_state', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.drive_sync_state', 'DELETE')
  and not has_table_privilege('authenticated', 'public.cloud_backup_runs', 'INSERT')
  and not has_table_privilege('authenticated', 'public.cloud_backup_runs', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.cloud_backup_runs', 'DELETE'),
  'authenticated users cannot bypass audited write operations on any owner table'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select is(
  (select count(*)::integer from (
    select owner_id from public.ledger_transactions where id = 'test-tx-b-1'
    union all select owner_id from public.staged_transactions where id = 'test-tx-b-1'
    union all select owner_id from public.recalculation_state where owner_id = '10000000-0000-4000-8000-000000000002'
    union all select owner_id from public.attachments where id = 'test-att-b'
    union all select owner_id from public.audit_events where id = 'test-audit-b'
    union all select owner_id from public.app_settings where owner_id = '10000000-0000-4000-8000-000000000002'
    union all select owner_id from public.google_drive_connections where owner_id = '10000000-0000-4000-8000-000000000002'
    union all select owner_id from public.drive_sync_state where owner_id = '10000000-0000-4000-8000-000000000002'
    union all select owner_id from public.cloud_backup_runs where owner_id = '10000000-0000-4000-8000-000000000002'
  ) own_rows),
  9,
  'owner B can read its own rows across the nine tables'
);

reset role;

select ok(
  not has_table_privilege('anon', 'public.ledger_transactions', 'SELECT')
  and not has_table_privilege('anon', 'public.staged_transactions', 'SELECT')
  and not has_table_privilege('anon', 'public.recalculation_state', 'SELECT')
  and not has_table_privilege('anon', 'public.attachments', 'SELECT')
  and not has_table_privilege('anon', 'public.audit_events', 'SELECT')
  and not has_table_privilege('anon', 'public.app_settings', 'SELECT')
  and not has_table_privilege('anon', 'public.google_drive_connections', 'SELECT')
  and not has_table_privilege('anon', 'public.drive_sync_state', 'SELECT')
  and not has_table_privilege('anon', 'public.cloud_backup_runs', 'SELECT'),
  'anonymous role has no SELECT grants on any owner table'
);

reset role;
set local role service_role;
select is(
  (select count(*)::integer from (
    select id from public.ledger_transactions
    union all select id from public.staged_transactions
    union all select owner_id::text from public.recalculation_state
    union all select id from public.attachments
    union all select id from public.audit_events
    union all select owner_id::text from public.app_settings
    union all select owner_id::text from public.google_drive_connections
    union all select owner_id::text from public.drive_sync_state
    union all select id::text from public.cloud_backup_runs
  ) all_owner_rows),
  21,
  'service_role intentionally bypasses owner RLS for trusted server operations'
);
select is(
  (select octet_length(refresh_token_ciphertext)::integer
   from public.google_drive_connections
   where owner_id = '10000000-0000-4000-8000-000000000001'),
  1,
  'service_role can read the encrypted token column for server-side Drive work'
);
select throws_ok(
  $$select * from private.begin_ledger_mutation(
    '10000000-0000-4000-8000-000000000001', 1
  )$$,
  '42501', null,
  'service_role cannot bypass the internal mutation helper directly'
);
select ok(
  not has_table_privilege('service_role', 'public.ledger_transactions', 'INSERT')
  and not has_table_privilege('service_role', 'public.ledger_transactions', 'UPDATE')
  and not has_table_privilege('service_role', 'public.ledger_transactions', 'DELETE')
  and not has_table_privilege('service_role', 'public.staged_transactions', 'INSERT')
  and not has_table_privilege('service_role', 'public.staged_transactions', 'UPDATE')
  and not has_table_privilege('service_role', 'public.staged_transactions', 'DELETE')
  and not has_table_privilege('service_role', 'public.recalculation_state', 'INSERT')
  and not has_table_privilege('service_role', 'public.recalculation_state', 'UPDATE')
  and not has_table_privilege('service_role', 'public.recalculation_state', 'DELETE')
  and not has_table_privilege('service_role', 'public.attachments', 'INSERT')
  and not has_table_privilege('service_role', 'public.attachments', 'UPDATE')
  and not has_table_privilege('service_role', 'public.attachments', 'DELETE')
  and not has_table_privilege('service_role', 'public.audit_events', 'INSERT')
  and not has_table_privilege('service_role', 'public.audit_events', 'UPDATE')
  and not has_table_privilege('service_role', 'public.audit_events', 'DELETE')
  and not has_table_privilege('service_role', 'public.app_settings', 'INSERT')
  and not has_table_privilege('service_role', 'public.app_settings', 'UPDATE')
  and not has_table_privilege('service_role', 'public.app_settings', 'DELETE')
  and not has_table_privilege('service_role', 'public.google_drive_connections', 'INSERT')
  and not has_table_privilege('service_role', 'public.google_drive_connections', 'UPDATE')
  and not has_table_privilege('service_role', 'public.google_drive_connections', 'DELETE')
  and not has_table_privilege('service_role', 'public.drive_sync_state', 'INSERT')
  and not has_table_privilege('service_role', 'public.drive_sync_state', 'UPDATE')
  and not has_table_privilege('service_role', 'public.drive_sync_state', 'DELETE')
  and not has_table_privilege('service_role', 'public.cloud_backup_runs', 'INSERT')
  and not has_table_privilege('service_role', 'public.cloud_backup_runs', 'UPDATE')
  and not has_table_privilege('service_role', 'public.cloud_backup_runs', 'DELETE'),
  'service_role has no direct DML grants on owner tables'
);
select throws_ok(
  $$insert into public.audit_events (
      id, owner_id, sequence, transaction_id, event_type, timestamp
    ) values (
      'test-audit-service', '10000000-0000-4000-8000-000000000001', 2,
      'test-tx-a-1', 'transaction_updated', now()
    )$$,
  '42501', null,
  'service_role must use a trusted transactional RPC to append audit rows'
);
reset role;

set local request.jwt.claim.sub = '';
set local role anon;
select throws_ok(
  $$select id from public.ledger_transactions$$,
  '42501', null,
  'anonymous role cannot query ledger rows'
);
select throws_ok(
  $$select id from public.staged_transactions$$,
  '42501', null,
  'anonymous role cannot query staged rows'
);
select throws_ok(
  $$select owner_id from public.recalculation_state$$,
  '42501', null,
  'anonymous role cannot query recalculation state'
);
select throws_ok(
  $$select id from public.attachments$$,
  '42501', null,
  'anonymous role cannot query attachment metadata'
);
select throws_ok(
  $$select id from public.audit_events$$,
  '42501', null,
  'anonymous role cannot query audit events'
);
select throws_ok(
  $$select owner_id from public.app_settings$$,
  '42501', null,
  'anonymous role cannot query settings'
);
select throws_ok(
  $$select owner_id from public.google_drive_connections$$,
  '42501', null,
  'anonymous role cannot query Drive connections'
);
select throws_ok(
  $$select owner_id from public.drive_sync_state$$,
  '42501', null,
  'anonymous role cannot query Drive sync state'
);
select throws_ok(
  $$select id from public.cloud_backup_runs$$,
  '42501', null,
  'anonymous role cannot query backup runs'
);
select throws_ok(
  $$select public.bootstrap_ledger_owner()$$,
  '42501', null,
  'anonymous role cannot bootstrap an owner'
);
reset role;

select throws_ok(
  $$select * from private.begin_ledger_mutation(
    '10000000-0000-4000-8000-000000000003', 0
  )$$,
  '55000', null,
  'ledger mutations require the owner bootstrap rows'
);

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select lives_ok(
  $$select public.bootstrap_ledger_owner()$$,
  'an authenticated owner can bootstrap default settings and recalculation state'
);
select is(
  (select count(*)::integer from (
    select owner_id from public.app_settings where owner_id = auth.uid()
    union all
    select owner_id from public.recalculation_state where owner_id = auth.uid()
  ) bootstrap_rows),
  2,
  'owner bootstrap creates both singleton rows for the signed-in user'
);
select is(
  (select supplier_json ->> 'name'
   from public.app_settings where owner_id = auth.uid()),
  '',
  'owner bootstrap uses the existing empty supplier setting default'
);
select is(
  (select revision from public.recalculation_state where owner_id = auth.uid()),
  0::bigint,
  'owner bootstrap starts the ledger revision at zero'
);
select lives_ok(
  $$select public.bootstrap_ledger_owner()$$,
  'owner bootstrap is safe to call repeatedly'
);
select is(
  (select count(*)::integer from (
    select owner_id from public.app_settings where owner_id = auth.uid()
    union all
    select owner_id from public.recalculation_state where owner_id = auth.uid()
  ) bootstrap_rows),
  2,
  'repeated bootstrap creates no duplicate owner rows'
);
reset role;
update public.app_settings
set supplier_json = pg_catalog.jsonb_set(
  supplier_json, '{name}', pg_catalog.to_jsonb('Preserved Supplier'::text), true
)
where owner_id = '10000000-0000-4000-8000-000000000003';
set local role authenticated;
select lives_ok(
  $$select public.bootstrap_ledger_owner()$$,
  'repeated owner bootstrap succeeds after settings have been customized'
);
select is(
  (select supplier_json ->> 'name'
   from public.app_settings where owner_id = auth.uid()),
  'Preserved Supplier',
  'owner bootstrap does not overwrite existing settings'
);
reset role;
select throws_ok(
  $$update public.recalculation_state
    set pending = pending
    where owner_id = '10000000-0000-4000-8000-000000000003'$$,
  '23514', null,
  'recalculation state updates must advance the ledger revision exactly once'
);

create temporary table phase1_test_revision_slots on commit drop as
select * from private.begin_ledger_mutation(
  '10000000-0000-4000-8000-000000000002', 0
);
select is(
  (select new_revision from phase1_test_revision_slots),
  1::bigint,
  'revision helper reserves the next revision while locking the owner row'
);
select is(
  (select next_transaction_sequence from phase1_test_revision_slots),
  2::bigint,
  'revision lock reserves the next transaction sequence'
);
select is(
  (select next_audit_sequence from phase1_test_revision_slots),
  2::bigint,
  'revision lock reserves the next audit sequence'
);
update public.recalculation_state
set revision = (select new_revision from phase1_test_revision_slots)
where owner_id = '10000000-0000-4000-8000-000000000002'
  and revision = 0;
select is(
  (select revision from public.recalculation_state
   where owner_id = '10000000-0000-4000-8000-000000000002'),
  1::bigint,
  'the final RPC state update commits the reserved revision once'
);
select throws_ok(
  $$select * from private.begin_ledger_mutation(
    '10000000-0000-4000-8000-000000000002', 0
  )$$,
  '40001', null,
  'stale ledger revision is rejected without advancing the revision again'
);

select is(
  (select public from storage.buckets where id = 'supplier-ledger-attachments'),
  false,
  'invoice attachment bucket is private'
);
select is(
  (select file_size_limit::bigint from storage.buckets where id = 'supplier-ledger-attachments'),
  10485760::bigint,
  'invoice attachment bucket preserves the 10 MiB limit'
);
select is(
  (select count(*)::integer from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname like 'supplier_ledger_invoice_owner_%'
     and coalesce(qual, '') || coalesce(with_check, '') like '%storage.foldername%'
     and coalesce(qual, '') || coalesce(with_check, '') like '%auth.uid%'),
  4,
  'private invoice bucket policies enforce the owner-folder rule for all four operations'
);
select is(
  (select count(*)::integer from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname like 'supplier_ledger_invoice_guard_%'
     and permissive = 'RESTRICTIVE'),
  4,
  'restrictive Storage guards prevent broad policies from crossing owners'
);

select throws_ok(
  $$insert into public.cloud_backup_runs
    (owner_id, status, snapshot_revision, object_prefix)
    values ('10000000-0000-4000-8000-000000000001', 'complete', 1, 'owner-a/backups/no-time')$$,
  '23514', null,
  'a completed backup requires a completion timestamp'
);
select throws_ok(
  $$insert into public.cloud_backup_runs
    (owner_id, status, completed_at, snapshot_revision, object_prefix)
    values ('10000000-0000-4000-8000-000000000001', 'complete', now(), 1, 'owner-a/backups/no-hash')$$,
  '23514', null,
  'a completed backup requires an archive hash'
);
select throws_ok(
  $$insert into public.cloud_backup_runs
    (owner_id, status, completed_at, snapshot_revision, object_prefix, archive_sha256)
    values (
      '10000000-0000-4000-8000-000000000001', 'complete', now(), 1, '   ', repeat('c', 64)
    )$$,
  '23514', null,
  'a completed backup requires a non-empty storage prefix'
);
select throws_ok(
  $$insert into public.cloud_backup_runs
    (owner_id, status, completed_at, snapshot_revision, object_prefix)
    values ('10000000-0000-4000-8000-000000000001', 'queued', now(), 1, 'owner-a/backups/queued-time')$$,
  '23514', null,
  'a queued backup cannot have a completion timestamp'
);
select throws_ok(
  $$insert into public.cloud_backup_runs
    (owner_id, status, snapshot_revision, object_prefix)
    values ('10000000-0000-4000-8000-000000000001', 'failed', 1, 'owner-a/backups/failed-no-time')$$,
  '23514', null,
  'a failed backup records its terminal timestamp'
);

select throws_ok(
  $$update public.drive_sync_state
    set requested_revision = 1
    where owner_id = '10000000-0000-4000-8000-000000000002'$$,
  '23514', null,
  'idle Drive state cannot hide an incomplete revision'
);
select throws_ok(
  $$update public.drive_sync_state
    set requested_revision = 1, status = 'retry_wait'
    where owner_id = '10000000-0000-4000-8000-000000000002'$$,
  '23514', null,
  'retry_wait requires a scheduled next attempt'
);
select throws_ok(
  $$update public.drive_sync_state
    set requested_revision = 1, status = 'processing'
    where owner_id = '10000000-0000-4000-8000-000000000002'$$,
  '23514', null,
  'processing Drive state requires an active lease'
);
select lives_ok(
  $$update public.drive_sync_state
    set requested_revision = 1, status = 'pending'
    where owner_id = '10000000-0000-4000-8000-000000000002'$$,
  'a pending Drive revision is valid without a lease or retry time'
);
select lives_ok(
  $$update public.drive_sync_state
    set status = 'retry_wait', next_attempt_at = now()
    where owner_id = '10000000-0000-4000-8000-000000000002'$$,
  'a retry Drive revision is valid with a scheduled next attempt'
);

select throws_ok(
  $$insert into public.ledger_transactions
    (id, owner_id, sequence, tx_date, created_at, billed_paise, paid_paise)
    values ('test-over-max', '10000000-0000-4000-8000-000000000001', 20,
      '2026-01-01', now(), 10000000001, 0)$$,
  '23514', null,
  'financial amounts above the existing paise limit are rejected'
);
select throws_ok(
  $$insert into public.ledger_transactions
    (id, owner_id, sequence, tx_date, created_at, billed_paise, paid_paise)
    values ('test-negative', '10000000-0000-4000-8000-000000000001', 21,
      '2026-01-01', now(), -1, 0)$$,
  '23514', null,
  'negative financial amounts are rejected'
);
select throws_ok(
  $$insert into public.ledger_transactions
    (id, owner_id, sequence, tx_date, created_at, billed_paise, paid_paise)
    values ('test-duplicate-sequence', '10000000-0000-4000-8000-000000000001', 1,
      '2026-01-01', now(), 100, 0)$$,
  '23505', null,
  'transaction sequence values are unique per owner'
);
select throws_ok(
  $$insert into public.ledger_transactions
    (id, owner_id, sequence, tx_date, created_at, billed_paise, paid_paise)
    values ('test-zero-pair', '10000000-0000-4000-8000-000000000001', 22,
      '2026-01-01', now(), 0, 0)$$,
  '23514', null,
  'a transaction with both amounts zero is rejected'
);
select throws_ok(
  $$insert into public.attachments
    (id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at)
    values ('test-bad-fk', '10000000-0000-4000-8000-000000000001', 'test-tx-b-1',
      'cross-owner.png', 'image/png', 100,
      '10000000-0000-4000-8000-000000000001/attachments/cross-owner.png', now())$$,
  '23503', null,
  'an attachment cannot reference a transaction owned by a different user'
);
select throws_ok(
  $$insert into public.attachments
    (id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at)
    values ('test-bad-path-owner', '10000000-0000-4000-8000-000000000001', 'test-tx-a-1',
      'foreign.png', 'image/png', 100,
      '10000000-0000-4000-8000-000000000002/attachments/foreign.png', now())$$,
  '23514', null,
  'an attachment Storage path must start with its row owner UUID'
);
select throws_ok(
  $$insert into public.attachments
    (id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at)
    values ('test-bad-path-folder', '10000000-0000-4000-8000-000000000001', 'test-tx-a-1',
      'wrong-folder.png', 'image/png', 100,
      '10000000-0000-4000-8000-000000000001/invoices/wrong-folder.png', now())$$,
  '23514', null,
  'an attachment Storage path must use the attachments folder'
);
select throws_ok(
  $$insert into public.attachments
    (id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at)
    values ('test-bad-path-nested', '10000000-0000-4000-8000-000000000001', 'test-tx-a-1',
      'nested.png', 'image/png', 100,
      '10000000-0000-4000-8000-000000000001/attachments/nested/file.png', now())$$,
  '23514', null,
  'an attachment Storage path cannot introduce extra path segments'
);
select throws_ok(
  $$insert into public.attachments
    (id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at)
    values ('test-bad-mime', '10000000-0000-4000-8000-000000000001', 'test-tx-a-1',
      'document.pdf', 'application/pdf', 100,
      '10000000-0000-4000-8000-000000000001/attachments/document.pdf', now())$$,
  '23514', null,
  'attachment metadata rejects unsupported MIME types'
);
select throws_ok(
  $$insert into public.attachments
    (id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at)
    values ('test-oversized-attachment', '10000000-0000-4000-8000-000000000001', 'test-tx-a-1',
      'large.png', 'image/png', 10485761,
      '10000000-0000-4000-8000-000000000001/attachments/large.png', now())$$,
  '23514', null,
  'attachment metadata rejects files above 10 MiB'
);
select throws_ok(
  $$insert into public.staged_transactions
    (id, owner_id, sequence, tx_date, created_at, billed_paise, paid_paise)
    values ('test-stage-orphan', '10000000-0000-4000-8000-000000000001', 99,
      '2026-01-01', now(), 100, 0)$$,
  '23503', null,
  'a staged transaction must match an existing ledger transaction'
);
select throws_ok(
  $$delete from public.ledger_transactions where id = 'test-tx-a-1'$$,
  '55000', null,
  'confirmed ledger transactions are soft-delete only, preserving stable IDs'
);
select throws_ok(
  $$truncate public.ledger_transactions cascade$$,
  '55000', null,
  'historical recalculation cannot truncate and rebuild the confirmed ledger'
);
select throws_ok(
  $$insert into public.audit_events
    (id, owner_id, sequence, transaction_id, event_type, timestamp)
    values (
      'test-audit-cross-owner', '10000000-0000-4000-8000-000000000001', 2,
      'test-tx-b-1', 'transaction_updated', now()
    )$$,
  '23503', null,
  'audit history cannot reference another owner’s transaction'
);
select throws_ok(
  $$insert into public.audit_events
    (id, owner_id, sequence, transaction_id, event_type, timestamp)
    values ('test-audit-duplicate-sequence', '10000000-0000-4000-8000-000000000001', 1,
      'test-tx-a-1', 'transaction_updated', now())$$,
  '23505', null,
  'audit sequence values are unique per owner'
);

select is(
  array(
    select resulting_balance from (
      select sum(paid_paise - billed_paise) over (
        order by tx_date, created_at, sequence
        rows between unbounded preceding and current row
      )::bigint as resulting_balance,
      tx_date, created_at, sequence
      from public.ledger_transactions
      where owner_id = '10000000-0000-4000-8000-000000000001'
        and deleted_at is null and inclusion_status = 'included'
    ) calculated
    order by tx_date, created_at, sequence
  ),
  array[-1000::bigint, -500::bigint],
  'confirmed running balances use previous + paid - billed and chronological ordering'
);
select is(
  array(
    select previous_balance from (
      select coalesce(sum(paid_paise - billed_paise) over (
        order by tx_date, created_at, sequence
        rows between unbounded preceding and 1 preceding
      ), 0)::bigint as previous_balance,
      tx_date, created_at, sequence
      from public.ledger_transactions
      where owner_id = '10000000-0000-4000-8000-000000000001'
        and deleted_at is null and inclusion_status = 'included'
    ) calculated
    order by tx_date, created_at, sequence
  ),
  array[0::bigint, -1000::bigint],
  'initial previous balance is zero and subsequent rows use the prior result'
);
select is(
  (select billed_paise from public.ledger_transactions where id = 'test-tx-a-1'),
  1000::bigint,
  'staging a historical edit leaves the confirmed transaction unchanged'
);

select throws_ok(
  $$update public.audit_events set summary_note = 'tampered' where id = 'test-audit-a'$$,
  '55000', null,
  'audit events reject UPDATE'
);
select throws_ok(
  $$delete from public.audit_events where id = 'test-audit-a'$$,
  '55000', null,
  'audit events reject DELETE'
);
select throws_ok(
  $$truncate public.audit_events$$,
  '55000', null,
  'audit events reject TRUNCATE'
);

update public.ledger_transactions
set description = 'Committed edit'
where id = 'test-tx-a-1' and version = 1;
select is(
  (select version from public.ledger_transactions where id = 'test-tx-a-1'),
  2::bigint,
  'compare-and-swap update advances the transaction version'
);
update public.ledger_transactions
set description = 'Stale edit'
where id = 'test-tx-a-1' and version = 1;
select is(
  (select count(*)::integer from public.ledger_transactions
   where id = 'test-tx-a-1' and description = 'Stale edit'),
  0,
  'a stale expected version changes no row'
);
select ok(
  (select updated_at > created_at from public.ledger_transactions where id = 'test-tx-a-1'),
  'transaction update trigger records a fresh exact updated_at timestamp'
);

select * from finish();
rollback;
