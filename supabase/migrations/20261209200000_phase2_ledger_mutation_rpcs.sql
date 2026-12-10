-- Phase 2 ledger mutation RPCs.
-- Confirmed transaction ids stay stable: historical recalculation updates rows
-- in place and never deletes, truncates, or reallocates sequence/created_at.
-- All client writes go through these audited functions. Direct DML stays revoked.

begin;

-- ---------------------------------------------------------------------------
-- Constraints the foundation still allowed to drift
-- ---------------------------------------------------------------------------

alter table public.staged_transactions
  drop constraint staged_transactions_verified_row_fk;

alter table public.staged_transactions
  add constraint staged_transactions_verified_row_fk
  foreign key (owner_id, id)
  references public.ledger_transactions (owner_id, id)
  on delete restrict;

alter table public.ledger_transactions
  add constraint ledger_transactions_id_not_blank
  check (length(btrim(id)) > 0);

alter table public.ledger_transactions
  add constraint ledger_transactions_deleted_after_creation
  check (deleted_at is null or deleted_at >= created_at);

alter table public.ledger_transactions
  add constraint ledger_transactions_restored_after_creation
  check (restored_at is null or restored_at >= created_at);

alter table public.staged_transactions
  add constraint staged_transactions_id_not_blank
  check (length(btrim(id)) > 0);

alter table public.staged_transactions
  add constraint staged_transactions_deleted_after_creation
  check (deleted_at is null or deleted_at >= created_at);

alter table public.staged_transactions
  add constraint staged_transactions_restored_after_creation
  check (restored_at is null or restored_at >= created_at);

alter table public.attachments
  add constraint attachments_id_not_blank
  check (length(btrim(id)) > 0);

alter table public.attachments
  add constraint attachments_filename_safe
  check (
    length(btrim(filename)) > 0
    and position(chr(47) in filename) = 0
    and position(chr(92) in filename) = 0
  );

alter table public.attachments
  add constraint attachments_owner_storage_path_unique
  unique (owner_id, storage_path);

alter table public.audit_events
  add constraint audit_events_id_not_blank
  check (length(btrim(id)) > 0);

create or replace function public.enforce_ledger_transaction_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
    or new.owner_id is distinct from old.owner_id
    or new.sequence is distinct from old.sequence
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Confirmed transaction id, owner, sequence, and created_at are immutable.'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_ledger_transaction_identity()
  from public, anon, authenticated, service_role;

create trigger trg_ledger_transactions_identity
before update on public.ledger_transactions
for each row execute function public.enforce_ledger_transaction_identity();

create or replace function public.enforce_staged_transaction_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_sequence bigint;
  v_created_at timestamptz;
begin
  select transaction_row.sequence, transaction_row.created_at
    into v_sequence, v_created_at
    from public.ledger_transactions as transaction_row
    where transaction_row.owner_id = new.owner_id
      and transaction_row.id = new.id;

  if not found then
    raise exception 'A staged transaction must match a confirmed ledger row.'
      using errcode = '23503';
  end if;

  if new.sequence is distinct from v_sequence
    or new.created_at is distinct from v_created_at
  then
    raise exception 'Staged transactions must preserve the confirmed sequence and created_at.'
      using errcode = '23514';
  end if;

  if tg_op = 'UPDATE'
    and (new.id is distinct from old.id or new.owner_id is distinct from old.owner_id)
  then
    raise exception 'Staged transaction id and owner are immutable.'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_staged_transaction_identity()
  from public, anon, authenticated, service_role;

create trigger trg_staged_transactions_identity
before insert or update on public.staged_transactions
for each row execute function public.enforce_staged_transaction_identity();

create or replace function public.enforce_audit_change_shape()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from jsonb_array_elements(new.changes_json) as change_row(change)
    where jsonb_typeof(change_row.change) <> 'object'
      or jsonb_typeof(change_row.change -> 'field') <> 'string'
      or jsonb_typeof(change_row.change -> 'previousValue') <> 'string'
      or jsonb_typeof(change_row.change -> 'newValue') <> 'string'
  ) then
    raise exception 'Audit changes must be objects with string field, previousValue, and newValue.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_audit_change_shape()
  from public, anon, authenticated, service_role;

create trigger trg_audit_events_change_shape
before insert or update on public.audit_events
for each row execute function public.enforce_audit_change_shape();

create or replace function public.enforce_pending_edited_ids()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
    from jsonb_array_elements(new.pending_edited_ids_json) as id_row(element)
    where jsonb_typeof(id_row.element) <> 'string'
      or length(id_row.element #>> '{}') = 0
  ) then
    raise exception 'Pending edited ids must be a JSON array of non-empty strings.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_pending_edited_ids()
  from public, anon, authenticated, service_role;

create trigger trg_recalculation_state_pending_ids
before insert or update on public.recalculation_state
for each row execute function public.enforce_pending_edited_ids();

-- ---------------------------------------------------------------------------
-- Private helpers. Not part of the Data API.
-- ---------------------------------------------------------------------------

create or replace function private.current_owner()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  v_owner := auth.uid();
  if v_owner is null then
    raise exception 'A signed-in owner is required.'
      using errcode = '42501';
  end if;
  return v_owner;
end;
$$;

create or replace function private.begin_owner_mutation(p_expected_revision bigint)
returns table (
  owner_id uuid,
  new_revision bigint,
  next_transaction_sequence bigint,
  next_audit_sequence bigint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  owner_id := private.current_owner();
  select
    helper.new_revision,
    helper.next_transaction_sequence,
    helper.next_audit_sequence
    into new_revision, next_transaction_sequence, next_audit_sequence
    from private.begin_ledger_mutation(owner_id, p_expected_revision) as helper;
  return next;
end;
$$;

create or replace function private.format_inr(p_paise bigint)
returns text
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v_sign text := case when p_paise < 0 then '-' else '' end;
  v_abs bigint := abs(p_paise);
  v_rupees text := (v_abs / 100)::text;
  v_fraction text := pg_catalog.lpad((v_abs % 100)::text, 2, '0');
  v_head text;
  v_grouped text := '';
begin
  if pg_catalog.length(v_rupees) <= 3 then
    v_grouped := v_rupees;
  else
    v_head := pg_catalog.left(v_rupees, pg_catalog.length(v_rupees) - 3);
    while pg_catalog.length(v_head) > 2 loop
      v_grouped := ',' || pg_catalog.right(v_head, 2) || v_grouped;
      v_head := pg_catalog.left(v_head, pg_catalog.length(v_head) - 2);
    end loop;
    v_grouped := v_head || v_grouped || ',' || pg_catalog.right(v_rupees, 3);
  end if;
  return v_sign || chr(8377) || v_grouped || '.' || v_fraction;
end;
$$;

create or replace function private.earliest_date(p_left date, p_right date)
returns date
language sql
immutable
security definer
set search_path = ''
as $$
  select case
    when p_left is null then p_right
    when p_right is null then p_left
    when p_left < p_right then p_left
    else p_right
  end;
$$;

create or replace function private.append_edited_id(p_ids jsonb, p_id text)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select case
    when pg_catalog.jsonb_exists(coalesce(p_ids, '[]'::jsonb), p_id) then p_ids
    else coalesce(p_ids, '[]'::jsonb) || jsonb_build_array(p_id)
  end;
$$;

create or replace function private.normalize_description(p_value text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.btrim(p_value), '');
$$;

create or replace function private.normalize_invoice(p_value text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select nullif(pg_catalog.btrim(p_value), '');
$$;

create or replace function private.sum_outstanding(p_owner uuid, p_staged boolean)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(entry.paid_paise - entry.billed_paise), 0)::bigint
  from (
    select transaction_row.paid_paise, transaction_row.billed_paise
    from public.ledger_transactions as transaction_row
    where p_staged = false
      and transaction_row.owner_id = p_owner
      and transaction_row.deleted_at is null
      and transaction_row.inclusion_status = 'included'
    union all
    select staged_row.paid_paise, staged_row.billed_paise
    from public.staged_transactions as staged_row
    where p_staged = true
      and staged_row.owner_id = p_owner
      and staged_row.deleted_at is null
      and staged_row.inclusion_status = 'included'
  ) as entry;
$$;

create or replace function private.resulting_balance(
  p_owner uuid,
  p_transaction_id text
)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select calculated.resulting
  from (
    select
      transaction_row.id,
      sum(transaction_row.paid_paise - transaction_row.billed_paise) over (
        order by transaction_row.tx_date, transaction_row.created_at, transaction_row.sequence
      )::bigint as resulting
    from public.ledger_transactions as transaction_row
    where transaction_row.owner_id = p_owner
      and transaction_row.deleted_at is null
      and transaction_row.inclusion_status = 'included'
  ) as calculated
  where calculated.id = p_transaction_id;
$$;

create or replace function private.build_transaction_changes(
  p_old_date date,
  p_new_date date,
  p_old_description text,
  p_new_description text,
  p_old_invoice text,
  p_new_invoice text,
  p_old_paid bigint,
  p_new_paid bigint,
  p_old_billed bigint,
  p_new_billed bigint
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(change_row.change order by change_row.ord), '[]'::jsonb)
  from (
    select 1 as ord, jsonb_build_object(
      'field', 'Transaction Date',
      'previousValue', p_old_date::text,
      'newValue', p_new_date::text
    ) as change
    where p_old_date is distinct from p_new_date
    union all
    select 2, jsonb_build_object(
      'field', 'Description',
      'previousValue', case
        when coalesce(pg_catalog.btrim(p_old_description), '') = '' then chr(8212)
        else pg_catalog.btrim(p_old_description)
      end,
      'newValue', case
        when coalesce(pg_catalog.btrim(p_new_description), '') = '' then chr(8212)
        else pg_catalog.btrim(p_new_description)
      end
    )
    where coalesce(pg_catalog.btrim(p_old_description), '')
      is distinct from coalesce(pg_catalog.btrim(p_new_description), '')
    union all
    select 3, jsonb_build_object(
      'field', 'Invoice Reference',
      'previousValue', coalesce(nullif(pg_catalog.btrim(p_old_invoice), ''), chr(8212)),
      'newValue', coalesce(nullif(pg_catalog.btrim(p_new_invoice), ''), chr(8212))
    )
    where nullif(pg_catalog.btrim(p_old_invoice), '')
      is distinct from nullif(pg_catalog.btrim(p_new_invoice), '')
    union all
    select 4, jsonb_build_object(
      'field', 'Paid Amount',
      'previousValue', private.format_inr(p_old_paid),
      'newValue', private.format_inr(p_new_paid)
    )
    where p_old_paid is distinct from p_new_paid
    union all
    select 5, jsonb_build_object(
      'field', 'Billed Amount',
      'previousValue', private.format_inr(p_old_billed),
      'newValue', private.format_inr(p_new_billed)
    )
    where p_old_billed is distinct from p_new_billed
  ) as change_row;
$$;

create or replace function private.normalize_attachments(
  p_owner uuid,
  p_attachments jsonb
)
returns jsonb
language plpgsql
immutable
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_id text;
  v_filename text;
  v_mime text;
  v_size_text text;
  v_size integer;
  v_path text;
  v_segments text[];
  v_ids text[] := '{}';
  v_result jsonb := '[]'::jsonb;
begin
  if p_attachments is null or jsonb_typeof(p_attachments) <> 'array' then
    raise exception 'Attachments must be a JSON array.'
      using errcode = '22023';
  end if;

  for v_item in
    select element.value
    from jsonb_array_elements(p_attachments) as element(value)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each attachment must be a JSON object.'
        using errcode = '22023';
    end if;

    v_id := nullif(pg_catalog.btrim(coalesce(v_item ->> 'id', '')), '');
    v_filename := nullif(pg_catalog.btrim(coalesce(v_item ->> 'filename', '')), '');
    v_mime := coalesce(v_item ->> 'mimeType', v_item ->> 'mime_type');
    v_size_text := coalesce(v_item ->> 'sizeBytes', v_item ->> 'size_bytes');
    v_path := coalesce(v_item ->> 'storagePath', v_item ->> 'storage_path');

    if v_id is null or pg_catalog.length(v_id) > 200 or v_id ~ '[[:space:]/\\]' then
      raise exception 'Attachment id must be a non-empty single path segment.'
        using errcode = '22023';
    end if;
    if v_id = any(v_ids) then
      raise exception 'Attachment ids must be unique within the request.'
        using errcode = '22023';
    end if;
    if v_filename is null
      or pg_catalog.length(v_filename) > 500
      or pg_catalog.strpos(v_filename, chr(47)) > 0
      or pg_catalog.strpos(v_filename, chr(92)) > 0
    then
      raise exception 'Attachment filename must be a non-empty file name.'
        using errcode = '23514';
    end if;
    if v_mime not in ('image/jpeg', 'image/png', 'image/webp') then
      raise exception 'Attachment MIME type is not supported.'
        using errcode = '23514';
    end if;
    if v_size_text is null or v_size_text !~ '^[0-9]+$' then
      raise exception 'Attachment size must be a positive byte count.'
        using errcode = '23514';
    end if;
    v_size := v_size_text::integer;
    if v_size <= 0 or v_size > 10485760 then
      raise exception 'Attachment size must be between 1 byte and 10 MiB.'
        using errcode = '23514';
    end if;

    v_segments := pg_catalog.string_to_array(coalesce(v_path, ''), '/');
    if coalesce(pg_catalog.array_length(v_segments, 1), 0) <> 3
      or v_segments[1] is distinct from p_owner::text
      or v_segments[2] is distinct from 'attachments'
      or v_segments[3] in ('', '.', '..')
    then
      raise exception 'Attachment storage path must be <owner>/attachments/<file>.'
        using errcode = '23514';
    end if;

    v_ids := v_ids || v_id;
    v_result := v_result || jsonb_build_array(jsonb_build_object(
      'id', v_id,
      'filename', v_filename,
      'mime_type', v_mime,
      'size_bytes', v_size,
      'storage_path', v_path
    ));
  end loop;

  return v_result;
end;
$$;

create or replace function private.canonical_attachment_set(p_attachments jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(item.element order by item.element ->> 'id'), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_attachments, '[]'::jsonb)) as item(element);
$$;

create or replace function private.stored_attachment_set(
  p_owner uuid,
  p_transaction_id text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', attachment_row.id,
    'filename', attachment_row.filename,
    'mime_type', attachment_row.mime_type,
    'size_bytes', attachment_row.size_bytes,
    'storage_path', attachment_row.storage_path
  ) order by attachment_row.id), '[]'::jsonb)
  from public.attachments as attachment_row
  where attachment_row.owner_id = p_owner
    and attachment_row.transaction_id = p_transaction_id;
$$;

create or replace function private.sync_transaction_attachments(
  p_owner uuid,
  p_transaction_id text,
  p_attachments jsonb,
  p_timestamp timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desired jsonb := private.normalize_attachments(p_owner, p_attachments);
  v_item jsonb;
  v_existing record;
  v_id text;
  v_added jsonb := '[]'::jsonb;
  v_removed jsonb := '[]'::jsonb;
  v_ids text[];
begin
  select coalesce(array_agg(item.element ->> 'id'), '{}')
    into v_ids
    from jsonb_array_elements(v_desired) as item(element);

  for v_existing in
    select attachment_row.id, attachment_row.filename
    from public.attachments as attachment_row
    where attachment_row.owner_id = p_owner
      and attachment_row.transaction_id = p_transaction_id
    order by attachment_row.created_at, attachment_row.id
  loop
    if not (v_existing.id = any(v_ids)) then
      delete from public.attachments
      where owner_id = p_owner
        and id = v_existing.id;
      v_removed := v_removed || jsonb_build_array(jsonb_build_object(
        'id', v_existing.id,
        'filename', v_existing.filename
      ));
    end if;
  end loop;

  for v_item in
    select item.element
    from jsonb_array_elements(v_desired) as item(element)
  loop
    v_id := v_item ->> 'id';
    if exists (
      select 1
      from public.attachments as attachment_row
      where attachment_row.id = v_id
        and (
          attachment_row.owner_id is distinct from p_owner
          or attachment_row.transaction_id is distinct from p_transaction_id
        )
    ) then
      raise exception 'Attachment id % already belongs to another transaction.', v_id
        using errcode = '55000';
    end if;

    if exists (
      select 1
      from public.attachments as attachment_row
      where attachment_row.owner_id = p_owner
        and attachment_row.id = v_id
    ) then
      update public.attachments
      set filename = v_item ->> 'filename',
          mime_type = v_item ->> 'mime_type',
          size_bytes = (v_item ->> 'size_bytes')::integer,
          storage_path = v_item ->> 'storage_path'
      where owner_id = p_owner
        and id = v_id
        and transaction_id = p_transaction_id
        and (
          filename is distinct from (v_item ->> 'filename')
          or mime_type is distinct from (v_item ->> 'mime_type')
          or size_bytes is distinct from (v_item ->> 'size_bytes')::integer
          or storage_path is distinct from (v_item ->> 'storage_path')
        );
    else
      insert into public.attachments (
        id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at
      ) values (
        v_id,
        p_owner,
        p_transaction_id,
        v_item ->> 'filename',
        v_item ->> 'mime_type',
        (v_item ->> 'size_bytes')::integer,
        v_item ->> 'storage_path',
        p_timestamp
      );
      v_added := v_added || jsonb_build_array(jsonb_build_object(
        'id', v_id,
        'filename', v_item ->> 'filename'
      ));
    end if;
  end loop;

  return jsonb_build_object('added', v_added, 'removed', v_removed);
end;
$$;

create or replace function private.append_audit_event(
  p_owner uuid,
  p_sequence bigint,
  p_subject_kind text,
  p_transaction_id text,
  p_event_type text,
  p_timestamp timestamptz,
  p_description text,
  p_invoice_reference text,
  p_attachment_id text,
  p_attachment_filename text,
  p_changes jsonb,
  p_summary_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transaction_id text := case
    when p_subject_kind = 'ledger' then null
    else p_transaction_id
  end;
begin
  insert into public.audit_events (
    id, owner_id, sequence, subject_kind, transaction_id, event_type, timestamp,
    transaction_description, invoice_reference, attachment_id, attachment_filename,
    changes_json, summary_note
  ) values (
    'audit-' || substr(replace(p_owner::text, '-', ''), 1, 12) || '-' || p_sequence::text,
    p_owner,
    p_sequence,
    p_subject_kind,
    v_transaction_id,
    p_event_type,
    p_timestamp,
    coalesce(p_description, ''),
    p_invoice_reference,
    p_attachment_id,
    p_attachment_filename,
    coalesce(p_changes, '[]'::jsonb),
    p_summary_note
  );
end;
$$;

create or replace function private.append_attachment_audits(
  p_owner uuid,
  p_sequence bigint,
  p_transaction_id text,
  p_timestamp timestamptz,
  p_description text,
  p_invoice_reference text,
  p_added jsonb,
  p_removed jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sequence bigint := p_sequence;
  v_item jsonb;
begin
  for v_item in
    select item.element
    from jsonb_array_elements(coalesce(p_added, '[]'::jsonb)) as item(element)
  loop
    perform private.append_audit_event(
      p_owner, v_sequence, 'transaction', p_transaction_id,
      'invoice_attachment_added', p_timestamp, p_description, p_invoice_reference,
      v_item ->> 'id', v_item ->> 'filename', '[]'::jsonb,
      format('Attached invoice image "%s".', v_item ->> 'filename')
    );
    v_sequence := v_sequence + 1;
  end loop;

  for v_item in
    select item.element
    from jsonb_array_elements(coalesce(p_removed, '[]'::jsonb)) as item(element)
  loop
    perform private.append_audit_event(
      p_owner, v_sequence, 'transaction', p_transaction_id,
      'invoice_attachment_removed', p_timestamp, p_description, p_invoice_reference,
      v_item ->> 'id', v_item ->> 'filename', '[]'::jsonb,
      format('Removed invoice image "%s".', v_item ->> 'filename')
    );
    v_sequence := v_sequence + 1;
  end loop;

  return v_sequence;
end;
$$;

create or replace function private.stage_full_snapshot(p_owner uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.staged_transactions
  where owner_id = p_owner;

  insert into public.staged_transactions (
    id, owner_id, sequence, tx_date, created_at, description, invoice_reference,
    billed_paise, paid_paise, deleted_at, last_verified_resulting_paise,
    inclusion_status, restored_at
  )
  select
    transaction_row.id, transaction_row.owner_id, transaction_row.sequence,
    transaction_row.tx_date, transaction_row.created_at, transaction_row.description,
    transaction_row.invoice_reference, transaction_row.billed_paise, transaction_row.paid_paise,
    transaction_row.deleted_at, transaction_row.last_verified_resulting_paise,
    transaction_row.inclusion_status, transaction_row.restored_at
  from public.ledger_transactions as transaction_row
  where transaction_row.owner_id = p_owner;
end;
$$;

create or replace function private.snapshot_is_complete(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (
      select count(*)
      from public.ledger_transactions as transaction_row
      where transaction_row.owner_id = p_owner
    ) = (
      select count(*)
      from public.staged_transactions as staged_row
      where staged_row.owner_id = p_owner
    )
    and not exists (
      select 1
      from public.ledger_transactions as transaction_row
      where transaction_row.owner_id = p_owner
        and not exists (
          select 1
          from public.staged_transactions as staged_row
          where staged_row.owner_id = transaction_row.owner_id
            and staged_row.id = transaction_row.id
        )
    );
$$;

create or replace function private.commit_ledger_revision(
  p_owner uuid,
  p_new_revision bigint,
  p_pending boolean,
  p_pending_from_date date,
  p_pending_edited_ids jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.recalculation_state
  set revision = p_new_revision,
      pending = p_pending,
      pending_from_date = p_pending_from_date,
      pending_edited_ids_json = coalesce(p_pending_edited_ids, '[]'::jsonb)
  where owner_id = p_owner
    and revision = p_new_revision - 1;

  if not found then
    raise exception 'Ledger revision changed before the mutation could commit.'
      using errcode = '40001';
  end if;
end;
$$;

create or replace function private.mutation_result(
  p_outcome text,
  p_owner uuid,
  p_transaction_id text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_revision bigint;
  v_version bigint;
  v_sequence bigint;
  v_has_staged boolean;
begin
  select state.revision
    into v_revision
    from public.recalculation_state as state
    where state.owner_id = p_owner;

  select exists (
    select 1
    from public.staged_transactions as staged_row
    where staged_row.owner_id = p_owner
  )
    into v_has_staged;

  if p_transaction_id is not null then
    select transaction_row.version, transaction_row.sequence
      into v_version, v_sequence
      from public.ledger_transactions as transaction_row
      where transaction_row.owner_id = p_owner
        and transaction_row.id = p_transaction_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'outcome', p_outcome,
    'revision', v_revision,
    'transactionId', p_transaction_id,
    'version', v_version,
    'sequence', v_sequence,
    'outstandingPaise', private.sum_outstanding(p_owner, false),
    'stagedOutstandingPaise', case
      when v_has_staged then private.sum_outstanding(p_owner, true)
      else null
    end
  );
end;
$$;

create or replace function private.assert_amounts(p_billed bigint, p_paid bigint)
returns void
language plpgsql
immutable
security definer
set search_path = ''
as $$
begin
  if p_billed is null or p_paid is null
    or p_billed < 0 or p_paid < 0
    or p_billed > 10000000000 or p_paid > 10000000000
    or (p_billed = 0 and p_paid = 0)
  then
    raise exception 'Invalid monetary amounts.'
      using errcode = '23514';
  end if;
end;
$$;

create or replace function private.edit_affects_subsequent(
  p_owner uuid,
  p_transaction_id text,
  p_old_date date,
  p_old_created_at timestamptz,
  p_old_sequence bigint,
  p_new_date date
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ledger_transactions as other_row
    where other_row.owner_id = p_owner
      and other_row.id <> p_transaction_id
      and other_row.deleted_at is null
      and other_row.inclusion_status = 'included'
      and (
        (other_row.tx_date, other_row.created_at, other_row.sequence)
          > (p_old_date, p_old_created_at, p_old_sequence)
        or (other_row.tx_date, other_row.created_at, other_row.sequence)
          > (p_new_date, p_old_created_at, p_old_sequence)
      )
  );
$$;

create or replace function private.restore_affects_subsequent(
  p_owner uuid,
  p_transaction_id text,
  p_date date,
  p_created_at timestamptz,
  p_sequence bigint
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.ledger_transactions as other_row
    where other_row.owner_id = p_owner
      and other_row.id <> p_transaction_id
      and other_row.deleted_at is null
      and other_row.inclusion_status = 'included'
      and (other_row.tx_date, other_row.created_at, other_row.sequence)
        > (p_date, p_created_at, p_sequence)
  );
$$;

revoke all on function
  private.current_owner(),
  private.begin_owner_mutation(bigint),
  private.format_inr(bigint),
  private.earliest_date(date, date),
  private.append_edited_id(jsonb, text),
  private.normalize_description(text),
  private.normalize_invoice(text),
  private.sum_outstanding(uuid, boolean),
  private.resulting_balance(uuid, text),
  private.build_transaction_changes(date, date, text, text, text, text, bigint, bigint, bigint, bigint),
  private.normalize_attachments(uuid, jsonb),
  private.canonical_attachment_set(jsonb),
  private.stored_attachment_set(uuid, text),
  private.sync_transaction_attachments(uuid, text, jsonb, timestamptz),
  private.append_audit_event(uuid, bigint, text, text, text, timestamptz, text, text, text, text, jsonb, text),
  private.append_attachment_audits(uuid, bigint, text, timestamptz, text, text, jsonb, jsonb),
  private.stage_full_snapshot(uuid),
  private.snapshot_is_complete(uuid),
  private.commit_ledger_revision(uuid, bigint, boolean, date, jsonb),
  private.mutation_result(text, uuid, text),
  private.assert_amounts(bigint, bigint),
  private.edit_affects_subsequent(uuid, text, date, timestamptz, bigint, date),
  private.restore_affects_subsequent(uuid, text, date, timestamptz, bigint)
from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Public audited RPCs
-- ---------------------------------------------------------------------------

create or replace function public.create_ledger_transaction(
  p_expected_revision bigint,
  p_tx_date date,
  p_description text,
  p_invoice_reference text,
  p_billed_paise bigint,
  p_paid_paise bigint,
  p_attachments jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mutation record;
  v_pending boolean;
  v_now timestamptz;
  v_description text;
  v_invoice text;
  v_id text;
  v_summary text := '';
  v_sync jsonb;
begin
  perform private.assert_amounts(p_billed_paise, p_paid_paise);
  if p_tx_date is null then
    raise exception 'A transaction date is required.'
      using errcode = '22023';
  end if;

  select *
    into v_mutation
    from private.begin_owner_mutation(p_expected_revision);

  select state.pending
    into v_pending
    from public.recalculation_state as state
    where state.owner_id = v_mutation.owner_id;

  if v_pending then
    raise exception 'Cannot add a transaction while balance recalculation is pending.'
      using errcode = '55000';
  end if;

  v_now := pg_catalog.clock_timestamp();
  v_description := private.normalize_description(p_description);
  v_invoice := private.normalize_invoice(p_invoice_reference);
  v_id := 'tx-'
    || substr(replace(v_mutation.owner_id::text, '-', ''), 1, 12)
    || '-' || v_mutation.next_transaction_sequence::text
    || '-' || floor(extract(epoch from v_now) * 1000)::bigint::text;

  insert into public.ledger_transactions (
    id, owner_id, sequence, tx_date, created_at, updated_at, description,
    invoice_reference, billed_paise, paid_paise, deleted_at,
    last_verified_resulting_paise, inclusion_status, restored_at
  ) values (
    v_id, v_mutation.owner_id, v_mutation.next_transaction_sequence, p_tx_date,
    v_now, v_now, v_description, v_invoice, p_billed_paise, p_paid_paise,
    null, null, 'included', null
  );

  if p_billed_paise > 0 then
    v_summary := 'Billed ' || private.format_inr(p_billed_paise);
  end if;
  if p_paid_paise > 0 then
    if v_summary <> '' then
      v_summary := v_summary || ' • ';
    end if;
    v_summary := v_summary || 'Paid ' || private.format_inr(p_paid_paise);
  end if;

  perform private.append_audit_event(
    v_mutation.owner_id, v_mutation.next_audit_sequence, 'transaction', v_id,
    'transaction_created', v_now, v_description, v_invoice,
    null, null, '[]'::jsonb, v_summary
  );

  v_sync := private.sync_transaction_attachments(
    v_mutation.owner_id, v_id, coalesce(p_attachments, '[]'::jsonb), v_now
  );
  perform private.append_attachment_audits(
    v_mutation.owner_id,
    v_mutation.next_audit_sequence + 1,
    v_id, v_now, v_description, v_invoice,
    v_sync -> 'added', v_sync -> 'removed'
  );

  perform private.commit_ledger_revision(
    v_mutation.owner_id, v_mutation.new_revision, false, null, '[]'::jsonb
  );

  return private.mutation_result('created', v_mutation.owner_id, v_id);
end;
$$;

create or replace function public.update_ledger_transaction(
  p_expected_revision bigint,
  p_transaction_id text,
  p_expected_version bigint,
  p_tx_date date,
  p_description text,
  p_invoice_reference text,
  p_billed_paise bigint,
  p_paid_paise bigint,
  p_attachments jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mutation record;
  v_row public.ledger_transactions%rowtype;
  v_staged public.staged_transactions%rowtype;
  v_pending boolean;
  v_from date;
  v_edited jsonb;
  v_now timestamptz;
  v_description text;
  v_invoice text;
  v_source_date date;
  v_source_description text;
  v_source_invoice text;
  v_source_billed bigint;
  v_source_paid bigint;
  v_balance_changed boolean;
  v_affects boolean := false;
  v_changes jsonb;
  v_sync jsonb := '{"added":[],"removed":[]}'::jsonb;
  v_attachments_changed boolean := false;
  v_outcome text;
begin
  if p_transaction_id is null or pg_catalog.btrim(p_transaction_id) = '' then
    raise exception 'A transaction id is required.'
      using errcode = '22023';
  end if;
  if p_expected_version is null then
    raise exception 'An expected transaction version is required.'
      using errcode = '22004';
  end if;
  if p_tx_date is null then
    raise exception 'A transaction date is required.'
      using errcode = '22023';
  end if;
  perform private.assert_amounts(p_billed_paise, p_paid_paise);

  select *
    into v_mutation
    from private.begin_owner_mutation(p_expected_revision);

  select *
    into v_row
    from public.ledger_transactions as transaction_row
    where transaction_row.owner_id = v_mutation.owner_id
      and transaction_row.id = p_transaction_id
    for update;

  if not found then
    raise exception 'Transaction % was not found.', p_transaction_id
      using errcode = 'P0002';
  end if;
  if v_row.version <> p_expected_version then
    raise exception 'Transaction version is stale; reload before retrying.'
      using errcode = '40001';
  end if;

  select state.pending, state.pending_from_date, state.pending_edited_ids_json
    into v_pending, v_from, v_edited
    from public.recalculation_state as state
    where state.owner_id = v_mutation.owner_id;

  v_description := private.normalize_description(p_description);
  v_invoice := private.normalize_invoice(p_invoice_reference);
  v_now := pg_catalog.clock_timestamp();

  if v_pending then
    select *
      into v_staged
      from public.staged_transactions as staged_row
      where staged_row.owner_id = v_mutation.owner_id
        and staged_row.id = p_transaction_id
      for update;
    if not found then
      raise exception 'Staged historical recalculation does not match the confirmed ledger ids.'
        using errcode = '55000';
    end if;
    v_source_date := v_staged.tx_date;
    v_source_description := v_staged.description;
    v_source_invoice := v_staged.invoice_reference;
    v_source_billed := v_staged.billed_paise;
    v_source_paid := v_staged.paid_paise;
  else
    v_source_date := v_row.tx_date;
    v_source_description := v_row.description;
    v_source_invoice := v_row.invoice_reference;
    v_source_billed := v_row.billed_paise;
    v_source_paid := v_row.paid_paise;
  end if;

  v_balance_changed := v_source_date is distinct from p_tx_date
    or v_source_billed is distinct from p_billed_paise
    or v_source_paid is distinct from p_paid_paise;

  if v_pending and v_balance_changed then
    raise exception 'Cannot change transaction date or amounts while balance recalculation is pending.'
      using errcode = '55000';
  end if;

  if p_attachments is not null and private.canonical_attachment_set(
    private.normalize_attachments(v_mutation.owner_id, p_attachments)
  ) is distinct from private.canonical_attachment_set(
    private.stored_attachment_set(v_mutation.owner_id, p_transaction_id)
  ) then
    v_attachments_changed := true;
  end if;

  v_changes := private.build_transaction_changes(
    v_source_date, p_tx_date,
    v_source_description, v_description,
    v_source_invoice, v_invoice,
    v_source_paid, p_paid_paise,
    v_source_billed, p_billed_paise
  );

  if not v_balance_changed
    and not v_attachments_changed
    and v_changes = '[]'::jsonb
  then
    return private.mutation_result('unchanged', v_mutation.owner_id, p_transaction_id);
  end if;

  if v_attachments_changed then
    v_sync := private.sync_transaction_attachments(
      v_mutation.owner_id, p_transaction_id, p_attachments, v_now
    );
  end if;

  if jsonb_array_length(v_changes) > 0 then
    perform private.append_audit_event(
      v_mutation.owner_id, v_mutation.next_audit_sequence, 'transaction',
      p_transaction_id, 'transaction_updated', v_now, v_description, v_invoice,
      null, null, v_changes, null
    );
    perform private.append_attachment_audits(
      v_mutation.owner_id, v_mutation.next_audit_sequence + 1, p_transaction_id,
      v_now, v_description, v_invoice, v_sync -> 'added', v_sync -> 'removed'
    );
  else
    perform private.append_attachment_audits(
      v_mutation.owner_id, v_mutation.next_audit_sequence, p_transaction_id,
      v_now, v_description, v_invoice, v_sync -> 'added', v_sync -> 'removed'
    );
  end if;

  if v_pending then
    update public.staged_transactions
    set description = v_description,
        invoice_reference = v_invoice
    where owner_id = v_mutation.owner_id
      and id = p_transaction_id;
    perform private.commit_ledger_revision(
      v_mutation.owner_id, v_mutation.new_revision, true, v_from, v_edited
    );
    return private.mutation_result('metadata_while_pending', v_mutation.owner_id, p_transaction_id);
  end if;

  if v_balance_changed then
    v_affects := private.edit_affects_subsequent(
      v_mutation.owner_id, p_transaction_id, v_row.tx_date, v_row.created_at,
      v_row.sequence, p_tx_date
    );
  end if;

  if v_affects then
    perform private.stage_full_snapshot(v_mutation.owner_id);
    update public.staged_transactions
    set tx_date = p_tx_date,
        description = v_description,
        invoice_reference = v_invoice,
        billed_paise = p_billed_paise,
        paid_paise = p_paid_paise
    where owner_id = v_mutation.owner_id
      and id = p_transaction_id;
    perform private.commit_ledger_revision(
      v_mutation.owner_id,
      v_mutation.new_revision,
      true,
      private.earliest_date(v_from, private.earliest_date(v_row.tx_date, p_tx_date)),
      private.append_edited_id(v_edited, p_transaction_id)
    );
    return private.mutation_result('pending', v_mutation.owner_id, p_transaction_id);
  end if;

  update public.ledger_transactions
  set tx_date = p_tx_date,
      description = v_description,
      invoice_reference = v_invoice,
      billed_paise = p_billed_paise,
      paid_paise = p_paid_paise
  where owner_id = v_mutation.owner_id
    and id = p_transaction_id
    and (
      tx_date is distinct from p_tx_date
      or description is distinct from v_description
      or invoice_reference is distinct from v_invoice
      or billed_paise is distinct from p_billed_paise
      or paid_paise is distinct from p_paid_paise
    );

  v_outcome := 'verified';
  perform private.commit_ledger_revision(
    v_mutation.owner_id, v_mutation.new_revision, false, null, '[]'::jsonb
  );
  return private.mutation_result(v_outcome, v_mutation.owner_id, p_transaction_id);
end;
$$;

create or replace function public.delete_ledger_transaction(
  p_expected_revision bigint,
  p_transaction_id text,
  p_expected_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mutation record;
  v_row public.ledger_transactions%rowtype;
  v_pending boolean;
  v_now timestamptz;
  v_snapshot bigint;
begin
  if p_transaction_id is null or pg_catalog.btrim(p_transaction_id) = '' then
    raise exception 'A transaction id is required.'
      using errcode = '22023';
  end if;
  if p_expected_version is null then
    raise exception 'An expected transaction version is required.'
      using errcode = '22004';
  end if;

  select *
    into v_mutation
    from private.begin_owner_mutation(p_expected_revision);

  select *
    into v_row
    from public.ledger_transactions as transaction_row
    where transaction_row.owner_id = v_mutation.owner_id
      and transaction_row.id = p_transaction_id
    for update;

  if not found then
    raise exception 'Transaction % was not found.', p_transaction_id
      using errcode = 'P0002';
  end if;
  if v_row.version <> p_expected_version then
    raise exception 'Transaction version is stale; reload before retrying.'
      using errcode = '40001';
  end if;

  select state.pending
    into v_pending
    from public.recalculation_state as state
    where state.owner_id = v_mutation.owner_id;

  if v_pending then
    raise exception 'Cannot delete a transaction while balance recalculation is pending.'
      using errcode = '55000';
  end if;
  if v_row.deleted_at is not null then
    raise exception 'Transaction % is already deleted.', p_transaction_id
      using errcode = '55000';
  end if;

  v_now := pg_catalog.clock_timestamp();
  v_snapshot := private.resulting_balance(v_mutation.owner_id, p_transaction_id);
  if v_snapshot is null then
    v_snapshot := v_row.last_verified_resulting_paise;
  end if;

  update public.ledger_transactions
  set deleted_at = v_now,
      last_verified_resulting_paise = v_snapshot
  where owner_id = v_mutation.owner_id
    and id = p_transaction_id;

  perform private.append_audit_event(
    v_mutation.owner_id, v_mutation.next_audit_sequence, 'transaction',
    p_transaction_id, 'transaction_deleted', v_now, v_row.description,
    v_row.invoice_reference, null, null, '[]'::jsonb,
    'Soft-deleted and moved to Recycle Bin.'
  );
  perform private.commit_ledger_revision(
    v_mutation.owner_id, v_mutation.new_revision, false, null, '[]'::jsonb
  );

  return private.mutation_result('deleted', v_mutation.owner_id, p_transaction_id);
end;
$$;

create or replace function public.restore_ledger_transaction(
  p_expected_revision bigint,
  p_transaction_id text,
  p_expected_version bigint,
  p_mode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mutation record;
  v_row public.ledger_transactions%rowtype;
  v_pending boolean;
  v_from date;
  v_edited jsonb;
  v_now timestamptz;
  v_affects boolean;
  v_include_note text;
begin
  if p_mode not in ('include_in_balance', 'reference_only') then
    raise exception 'Restore mode must be include_in_balance or reference_only.'
      using errcode = '22023';
  end if;
  if p_transaction_id is null or pg_catalog.btrim(p_transaction_id) = '' then
    raise exception 'A transaction id is required.'
      using errcode = '22023';
  end if;
  if p_expected_version is null then
    raise exception 'An expected transaction version is required.'
      using errcode = '22004';
  end if;

  select *
    into v_mutation
    from private.begin_owner_mutation(p_expected_revision);

  select *
    into v_row
    from public.ledger_transactions as transaction_row
    where transaction_row.owner_id = v_mutation.owner_id
      and transaction_row.id = p_transaction_id
    for update;

  if not found then
    raise exception 'Transaction % was not found.', p_transaction_id
      using errcode = 'P0002';
  end if;
  if v_row.version <> p_expected_version then
    raise exception 'Transaction version is stale; reload before retrying.'
      using errcode = '40001';
  end if;

  select state.pending, state.pending_from_date, state.pending_edited_ids_json
    into v_pending, v_from, v_edited
    from public.recalculation_state as state
    where state.owner_id = v_mutation.owner_id;

  if v_row.deleted_at is null or (p_mode = 'include_in_balance' and v_pending) then
    return private.mutation_result('blocked', v_mutation.owner_id, p_transaction_id);
  end if;

  v_now := pg_catalog.clock_timestamp();
  perform private.append_audit_event(
    v_mutation.owner_id, v_mutation.next_audit_sequence, 'transaction',
    p_transaction_id, 'transaction_restored', v_now, v_row.description,
    v_row.invoice_reference, null, null, '[]'::jsonb,
    'Restored from Recycle Bin.'
  );

  if p_mode = 'reference_only' then
    if v_pending then
      update public.staged_transactions
      set deleted_at = null,
          inclusion_status = 'excluded_reference',
          restored_at = v_now
      where owner_id = v_mutation.owner_id
        and id = p_transaction_id;
      if not found then
        raise exception 'Staged historical recalculation does not match the confirmed ledger ids.'
          using errcode = '55000';
      end if;
    else
      update public.ledger_transactions
      set deleted_at = null,
          inclusion_status = 'excluded_reference',
          restored_at = v_now
      where owner_id = v_mutation.owner_id
        and id = p_transaction_id;
    end if;

    perform private.append_audit_event(
      v_mutation.owner_id, v_mutation.next_audit_sequence + 1, 'transaction',
      p_transaction_id, 'transaction_restored_reference_only', v_now, v_row.description,
      v_row.invoice_reference, null, null, '[]'::jsonb,
      'Marked Excluded from Balance — active financial totals unchanged.'
    );
    perform private.commit_ledger_revision(
      v_mutation.owner_id, v_mutation.new_revision, v_pending, v_from, v_edited
    );
    return private.mutation_result('reference_only', v_mutation.owner_id, p_transaction_id);
  end if;

  v_affects := private.restore_affects_subsequent(
    v_mutation.owner_id, p_transaction_id, v_row.tx_date, v_row.created_at, v_row.sequence
  );
  v_include_note := case
    when v_affects then 'Included in balance — historical recalculation pending.'
    else 'Included in active financial balance.'
  end;

  perform private.append_audit_event(
    v_mutation.owner_id, v_mutation.next_audit_sequence + 1, 'transaction',
    p_transaction_id, 'transaction_included_in_balance', v_now, v_row.description,
    v_row.invoice_reference, null, null, '[]'::jsonb, v_include_note
  );

  if v_affects then
    perform private.stage_full_snapshot(v_mutation.owner_id);
    update public.staged_transactions
    set deleted_at = null,
        inclusion_status = 'included',
        restored_at = v_now
    where owner_id = v_mutation.owner_id
      and id = p_transaction_id;
    perform private.commit_ledger_revision(
      v_mutation.owner_id,
      v_mutation.new_revision,
      true,
      private.earliest_date(v_from, v_row.tx_date),
      private.append_edited_id(v_edited, p_transaction_id)
    );
    return private.mutation_result('included_pending', v_mutation.owner_id, p_transaction_id);
  end if;

  update public.ledger_transactions
  set deleted_at = null,
      inclusion_status = 'included',
      restored_at = v_now
  where owner_id = v_mutation.owner_id
    and id = p_transaction_id;
  perform private.commit_ledger_revision(
    v_mutation.owner_id, v_mutation.new_revision, false, null, '[]'::jsonb
  );
  return private.mutation_result('included_verified', v_mutation.owner_id, p_transaction_id);
end;
$$;

create or replace function public.confirm_ledger_recalculation(
  p_expected_revision bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mutation record;
  v_pending boolean;
  v_edited jsonb;
  v_now timestamptz;
  v_outstanding bigint;
  v_subject_id text;
  v_subject_kind text := 'ledger';
  v_candidate text;
begin
  select *
    into v_mutation
    from private.begin_owner_mutation(p_expected_revision);

  select state.pending, state.pending_edited_ids_json
    into v_pending, v_edited
    from public.recalculation_state as state
    where state.owner_id = v_mutation.owner_id;

  if not v_pending then
    return private.mutation_result('idle', v_mutation.owner_id, null);
  end if;
  if not private.snapshot_is_complete(v_mutation.owner_id) then
    raise exception 'Staged historical recalculation does not match the confirmed ledger ids.'
      using errcode = '55000';
  end if;

  perform 1
  from public.ledger_transactions as transaction_row
  where transaction_row.owner_id = v_mutation.owner_id
  order by transaction_row.sequence
  for update;

  update public.ledger_transactions as transaction_row
  set tx_date = staged_row.tx_date,
      description = staged_row.description,
      invoice_reference = staged_row.invoice_reference,
      billed_paise = staged_row.billed_paise,
      paid_paise = staged_row.paid_paise,
      deleted_at = staged_row.deleted_at,
      last_verified_resulting_paise = staged_row.last_verified_resulting_paise,
      inclusion_status = staged_row.inclusion_status,
      restored_at = staged_row.restored_at
  from public.staged_transactions as staged_row
  where transaction_row.owner_id = v_mutation.owner_id
    and staged_row.owner_id = transaction_row.owner_id
    and staged_row.id = transaction_row.id
    and (
      transaction_row.tx_date,
      transaction_row.description,
      transaction_row.invoice_reference,
      transaction_row.billed_paise,
      transaction_row.paid_paise,
      transaction_row.deleted_at,
      transaction_row.last_verified_resulting_paise,
      transaction_row.inclusion_status,
      transaction_row.restored_at
    ) is distinct from (
      staged_row.tx_date,
      staged_row.description,
      staged_row.invoice_reference,
      staged_row.billed_paise,
      staged_row.paid_paise,
      staged_row.deleted_at,
      staged_row.last_verified_resulting_paise,
      staged_row.inclusion_status,
      staged_row.restored_at
    );

  v_outstanding := private.sum_outstanding(v_mutation.owner_id, false);
  delete from public.staged_transactions
  where owner_id = v_mutation.owner_id;

  if jsonb_array_length(coalesce(v_edited, '[]'::jsonb)) > 0 then
    v_candidate := v_edited ->> 0;
    if exists (
      select 1
      from public.ledger_transactions as transaction_row
      where transaction_row.owner_id = v_mutation.owner_id
        and transaction_row.id = v_candidate
    ) then
      v_subject_kind := 'transaction';
      v_subject_id := v_candidate;
    end if;
  end if;

  v_now := pg_catalog.clock_timestamp();
  perform private.append_audit_event(
    v_mutation.owner_id, v_mutation.next_audit_sequence, v_subject_kind, v_subject_id,
    'balance_recalculation_completed', v_now,
    'Ledger chronological balance recalculation', null, null, null, '[]'::jsonb,
    'Verified Supplier Credit Balance: ' || private.format_inr(v_outstanding)
  );
  perform private.commit_ledger_revision(
    v_mutation.owner_id, v_mutation.new_revision, false, null, '[]'::jsonb
  );

  return private.mutation_result('confirmed', v_mutation.owner_id, v_subject_id);
end;
$$;

create or replace function public.discard_ledger_recalculation(
  p_expected_revision bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mutation record;
  v_pending boolean;
  v_has_staged boolean;
begin
  select *
    into v_mutation
    from private.begin_owner_mutation(p_expected_revision);

  select state.pending
    into v_pending
    from public.recalculation_state as state
    where state.owner_id = v_mutation.owner_id;

  select exists (
    select 1
    from public.staged_transactions as staged_row
    where staged_row.owner_id = v_mutation.owner_id
  )
    into v_has_staged;

  if not v_pending and not v_has_staged then
    return private.mutation_result('idle', v_mutation.owner_id, null);
  end if;

  delete from public.staged_transactions
  where owner_id = v_mutation.owner_id;
  perform private.commit_ledger_revision(
    v_mutation.owner_id, v_mutation.new_revision, false, null, '[]'::jsonb
  );
  return private.mutation_result('discarded', v_mutation.owner_id, null);
end;
$$;

revoke all on function
  public.create_ledger_transaction(bigint, date, text, text, bigint, bigint, jsonb),
  public.update_ledger_transaction(bigint, text, bigint, date, text, text, bigint, bigint, jsonb),
  public.delete_ledger_transaction(bigint, text, bigint),
  public.restore_ledger_transaction(bigint, text, bigint, text),
  public.confirm_ledger_recalculation(bigint),
  public.discard_ledger_recalculation(bigint)
from public, anon;

grant execute on function
  public.create_ledger_transaction(bigint, date, text, text, bigint, bigint, jsonb),
  public.update_ledger_transaction(bigint, text, bigint, date, text, text, bigint, bigint, jsonb),
  public.delete_ledger_transaction(bigint, text, bigint),
  public.restore_ledger_transaction(bigint, text, bigint, text),
  public.confirm_ledger_recalculation(bigint),
  public.discard_ledger_recalculation(bigint)
to authenticated, service_role;

comment on function public.create_ledger_transaction(bigint, date, text, text, bigint, bigint, jsonb) is
  'Creates one included ledger transaction and its audit events for the signed-in owner. Rejects the call while a historical recalculation is pending.';
comment on function public.update_ledger_transaction(bigint, text, bigint, date, text, text, bigint, bigint, jsonb) is
  'Updates one transaction. Balance-affecting edits that would change later active rows are staged; confirmed ids, sequences, attachments, and audit links stay in place until confirm.';
comment on function public.delete_ledger_transaction(bigint, text, bigint) is
  'Soft-deletes one transaction and stores the server-computed resulting balance. Hard delete remains prohibited.';
comment on function public.restore_ledger_transaction(bigint, text, bigint, text) is
  'Restores a soft-deleted transaction into the balance or as an excluded reference. A balance restore that precedes later active rows is staged.';
comment on function public.confirm_ledger_recalculation(bigint) is
  'Applies a complete staged snapshot onto the confirmed rows by id. Transaction ids, sequences, created_at, attachments, and audit foreign keys are preserved.';
comment on function public.discard_ledger_recalculation(bigint) is
  'Drops the staged snapshot and clears pending recalculation without changing confirmed rows.';

commit;
