begin;

create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(93);

insert into auth.users (id, email)
values
  ('21000000-0000-4000-8000-000000000001', 'ledger-rpc-p@test.invalid'),
  ('21000000-0000-4000-8000-000000000002', 'ledger-rpc-q@test.invalid'),
  ('21000000-0000-4000-8000-000000000003', 'ledger-rpc-r@test.invalid');

select is(
  (select confdeltype::text
   from pg_constraint
   where conname = 'staged_transactions_verified_row_fk'),
  'r',
  'staged rows restrict deletion of the confirmed transaction they mirror'
);
select has_trigger(
  'public', 'ledger_transactions', 'trg_ledger_transactions_identity',
  'confirmed transaction identity is frozen before version bumps'
);
select has_trigger(
  'public', 'staged_transactions', 'trg_staged_transactions_identity',
  'staged snapshots cannot retarget sequence or created_at'
);
select has_function(
  'public', 'create_ledger_transaction',
  array['bigint', 'date', 'text', 'text', 'bigint', 'bigint', 'jsonb'],
  'create ledger RPC exists'
);
select has_function(
  'public', 'update_ledger_transaction',
  array['bigint', 'text', 'bigint', 'date', 'text', 'text', 'bigint', 'bigint', 'jsonb'],
  'update ledger RPC exists'
);
select has_function(
  'public', 'delete_ledger_transaction',
  array['bigint', 'text', 'bigint'],
  'delete ledger RPC exists'
);
select has_function(
  'public', 'restore_ledger_transaction',
  array['bigint', 'text', 'bigint', 'text'],
  'restore ledger RPC exists'
);
select has_function(
  'public', 'confirm_ledger_recalculation',
  array['bigint'],
  'confirm recalculation RPC exists'
);
select has_function(
  'public', 'discard_ledger_recalculation',
  array['bigint'],
  'discard recalculation RPC exists'
);
select is(private.format_inr(100000), chr(8377) || '1,000.00', 'INR formatting groups thousands');
select is(private.format_inr(10000000), chr(8377) || '1,00,000.00', 'INR formatting uses Indian digit groups');
select is(private.format_inr(-475000), '-' || chr(8377) || '4,750.00', 'negative balances keep the sign outside the rupee symbol');
select is(private.format_inr(0), chr(8377) || '0.00', 'zero balance formats as zero rupees');
select ok(
  has_function_privilege(
    'authenticated',
    'public.create_ledger_transaction(bigint, date, text, text, bigint, bigint, jsonb)',
    'EXECUTE'
  )
  and has_function_privilege(
    'service_role',
    'public.create_ledger_transaction(bigint, date, text, text, bigint, bigint, jsonb)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'anon',
    'public.create_ledger_transaction(bigint, date, text, text, bigint, bigint, jsonb)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'authenticated',
    'private.begin_ledger_mutation(uuid, bigint)',
    'EXECUTE'
  )
  and not has_schema_privilege('authenticated', 'private', 'USAGE')
  and not has_schema_privilege('anon', 'private', 'USAGE')
  and not has_schema_privilege('service_role', 'private', 'USAGE'),
  'clients can execute audited RPCs and cannot execute private mutation helpers'
);

select set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$select public.bootstrap_ledger_owner()$$,
  'owner P can bootstrap before ledger writes'
);
select throws_ok(
  $$select public.create_ledger_transaction(0, '2026-03-01', 'Zero', null, 0, 0)$$,
  '23514', null,
  'create rejects a zero amount pair before allocating a sequence'
);
select throws_ok(
  $$select public.create_ledger_transaction(
      0, '2026-03-01', 'Bad path', null, 100, 0,
      '[{"id":"bad-path","filename":"x.png","mimeType":"image/png","sizeBytes":10,"storagePath":"other/attachments/x.png"}]'::jsonb
    )$$,
  '23514', null,
  'create rejects an attachment path owned by someone else'
);
select throws_ok(
  $$select public.update_ledger_transaction(
      0, 'missing-tx', 1, '2026-03-01', 'Missing', null, 100, 0, null
    )$$,
  'P0002', null,
  'update does not reveal or alter another id that this owner does not have'
);

create temp table phase2_tx (
  label text primary key,
  id text not null
) on commit drop;

insert into phase2_tx (label, id)
select 'A', result ->> 'transactionId'
from (
  select public.create_ledger_transaction(
    0,
    '2026-03-01',
    'Opening bill',
    null,
    100000,
    0,
    jsonb_build_array(jsonb_build_object(
      'id', 'p-att-1',
      'filename', 'invoice-p.png',
      'mimeType', 'image/png',
      'sizeBytes', 128,
      'storagePath', '21000000-0000-4000-8000-000000000001/attachments/invoice-p.png'
    ))
  ) as result
) as created;

select is(
  (select result.sequence from public.ledger_transactions as result
   where result.id = (select id from phase2_tx where label = 'A')),
  1::bigint,
  'the first transaction allocates sequence 1 under the owner lock'
);
select is(
  (select count(*)::integer from public.audit_events
   where transaction_id = (select id from phase2_tx where label = 'A')),
  2,
  'create writes the transaction audit and the attachment audit'
);
select is(
  (select summary_note from public.audit_events
   where transaction_id = (select id from phase2_tx where label = 'A')
     and event_type = 'transaction_created'),
  'Billed ' || chr(8377) || '1,000.00',
  'create records the billed amount in the audit summary'
);

reset role;
select extensions.dblink_connect(
  'phase2_revision_lock_holder',
  format(
    'dbname=%s user=%s application_name=phase2_revision_lock_holder',
    current_database(), current_user
  )
);
select extensions.dblink_connect(
  'phase2_revision_lock_waiter',
  format(
    'dbname=%s user=%s application_name=phase2_revision_lock_waiter',
    current_database(), current_user
  )
);
select extensions.dblink_exec(
  'phase2_revision_lock_holder',
  'delete from public.recalculation_state where owner_id = ''21000000-0000-4000-8000-000000000004''::uuid'
);
select extensions.dblink_exec(
  'phase2_revision_lock_holder',
  'delete from auth.users where id = ''21000000-0000-4000-8000-000000000004''::uuid'
);
select extensions.dblink_exec(
  'phase2_revision_lock_holder',
  'insert into auth.users (id, email) values (''21000000-0000-4000-8000-000000000004'', ''ledger-rpc-lock@test.invalid'')'
);
select extensions.dblink_exec(
  'phase2_revision_lock_holder',
  'insert into public.recalculation_state (owner_id) values (''21000000-0000-4000-8000-000000000004''::uuid)'
);
select extensions.dblink_exec('phase2_revision_lock_holder', 'begin');
create temp table phase2_revision_lock_holder_pid on commit drop as
select remote.pid
from extensions.dblink(
  'phase2_revision_lock_holder',
  'select pg_backend_pid()'
) as remote(pid integer);
select *
from extensions.dblink(
  'phase2_revision_lock_holder',
  'select * from private.begin_ledger_mutation(''21000000-0000-4000-8000-000000000004''::uuid, 0)'
) as held(new_revision bigint, next_transaction_sequence bigint, next_audit_sequence bigint);

select is(
  extensions.dblink_send_query(
    'phase2_revision_lock_waiter',
    'select * from private.begin_ledger_mutation(''21000000-0000-4000-8000-000000000004''::uuid, 0)'
  ),
  1,
  'an independent waiter session submits a mutation against the locked owner'
);
do $$
declare
  v_deadline timestamptz := pg_catalog.clock_timestamp() + interval '5 seconds';
  v_waiting boolean := false;
begin
  loop
    select exists (
      select 1
      from pg_catalog.pg_stat_activity as waiter
      cross join phase2_revision_lock_holder_pid as holder
      where waiter.application_name = 'phase2_revision_lock_waiter'
        and waiter.state = 'active'
        and waiter.wait_event_type = 'Lock'
        and holder.pid = any(pg_catalog.pg_blocking_pids(waiter.pid))
    ) into v_waiting;
    exit when v_waiting or pg_catalog.clock_timestamp() >= v_deadline;
    perform pg_catalog.pg_sleep(0.05);
  end loop;
end;
$$;
select ok(
  exists (
    select 1
    from pg_catalog.pg_stat_activity as waiter
    cross join phase2_revision_lock_holder_pid as holder
    where waiter.application_name = 'phase2_revision_lock_waiter'
      and waiter.state = 'active'
      and waiter.wait_event_type = 'Lock'
      and holder.pid = any(pg_catalog.pg_blocking_pids(waiter.pid))
  ),
  'a second database session blocks on the revision row until the holder commits'
);
select extensions.dblink_exec(
  'phase2_revision_lock_holder',
  'update public.recalculation_state set revision = revision + 1 where owner_id = ''21000000-0000-4000-8000-000000000004''::uuid'
);
select extensions.dblink_exec('phase2_revision_lock_holder', 'commit');
do $$
declare
  v_deadline timestamptz := pg_catalog.clock_timestamp() + interval '5 seconds';
begin
  while extensions.dblink_is_busy('phase2_revision_lock_waiter') = 1
    and pg_catalog.clock_timestamp() < v_deadline
  loop
    perform pg_catalog.pg_sleep(0.05);
  end loop;
  if extensions.dblink_is_busy('phase2_revision_lock_waiter') = 1 then
    perform extensions.dblink_cancel_query('phase2_revision_lock_waiter');
  end if;
end;
$$;
select count(*)::integer
from extensions.dblink_get_result('phase2_revision_lock_waiter', false)
  as attempted(new_revision bigint, next_transaction_sequence bigint, next_audit_sequence bigint);
select ok(
  extensions.dblink_error_message('phase2_revision_lock_waiter') like '%Ledger revision is stale%',
  'the waiting session rechecks the committed revision and rejects the stale request'
);
select extensions.dblink_disconnect('phase2_revision_lock_waiter');
select extensions.dblink_exec(
  'phase2_revision_lock_holder',
  'delete from public.recalculation_state where owner_id = ''21000000-0000-4000-8000-000000000004''::uuid'
);
select extensions.dblink_exec(
  'phase2_revision_lock_holder',
  'delete from auth.users where id = ''21000000-0000-4000-8000-000000000004''::uuid'
);
select extensions.dblink_disconnect('phase2_revision_lock_holder');
select set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;

insert into phase2_tx (label, id)
select 'B', result ->> 'transactionId'
from (
  select public.create_ledger_transaction(
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000001'),
    '2026-03-03',
    'Part payment',
    null,
    0,
    25000,
    '[]'::jsonb
  ) as result
) as created;

create temp table phase2_identity on commit drop as
select id, sequence, created_at
from public.ledger_transactions
where owner_id = '21000000-0000-4000-8000-000000000001';

select is(
  (select result ->> 'outcome'
   from (
     select public.update_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000001'),
       (select id from phase2_tx where label = 'B'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'B')),
       '2026-03-03',
       'Part payment note',
       null,
       0,
       25000,
       null
     ) as result
   ) as updated),
  'verified',
  'a description-only edit of the latest row updates the confirmed ledger directly'
);
select is(
  (
    with prior as (
      select
        state.revision,
        (select max(audit_row.sequence)
         from public.audit_events as audit_row
         where audit_row.owner_id = '21000000-0000-4000-8000-000000000001') as audit_sequence
      from public.recalculation_state as state
      where state.owner_id = '21000000-0000-4000-8000-000000000001'
    )
    select (call.result ->> 'outcome') || ':' || (call.result ->> 'revision')
      || ':' || prior.audit_sequence::text
    from prior
    cross join lateral (
      select public.update_ledger_transaction(
        prior.revision,
        (select id from phase2_tx where label = 'B'),
        (select version from public.ledger_transactions
         where id = (select id from phase2_tx where label = 'B')),
        '2026-03-03',
        'Part payment note',
        null,
        0,
        25000,
        null
      ) as result
    ) as call
    where (call.result ->> 'revision')::bigint = prior.revision
      and (select max(audit_row.sequence)
           from public.audit_events as audit_row
           where audit_row.owner_id = '21000000-0000-4000-8000-000000000001')
        = prior.audit_sequence
  ),
  'unchanged:' || (
    select revision::text from public.recalculation_state
    where owner_id = '21000000-0000-4000-8000-000000000001'
  ) || ':' || (
    select max(sequence)::text from public.audit_events
    where owner_id = '21000000-0000-4000-8000-000000000001'
  ),
  'an identical update does not advance the revision or append an audit event'
);

select is(
  (select result ->> 'outcome'
   from (
     select public.update_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000001'),
       (select id from phase2_tx where label = 'A'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'A')),
       '2026-03-01',
       'Opening bill',
       null,
       500000,
       0,
       null
     ) as result
   ) as staged),
  'pending',
  'changing an earlier amount is staged instead of rewriting confirmed balances'
);
select is(
  (select billed_paise from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'A')),
  100000::bigint,
  'the confirmed bill stays unchanged while recalculation is pending'
);
select is(
  (select billed_paise from public.staged_transactions
   where id = (select id from phase2_tx where label = 'A')),
  500000::bigint,
  'the staged snapshot holds the proposed historical amount'
);
select is(
  (select coalesce(sum(paid_paise - billed_paise), 0)
   from public.ledger_transactions
   where owner_id = '21000000-0000-4000-8000-000000000001'
     and deleted_at is null
     and inclusion_status = 'included'),
  -75000::numeric,
  'confirmed outstanding balance ignores the staged historical edit'
);
select is(
  (select coalesce(sum(paid_paise - billed_paise), 0)
   from public.staged_transactions
   where owner_id = '21000000-0000-4000-8000-000000000001'
     and deleted_at is null
     and inclusion_status = 'included'),
  -475000::numeric,
  'staged outstanding balance uses previous plus paid minus billed'
);
select throws_ok(
  format(
    $$select public.create_ledger_transaction(%s, '2026-03-04', 'Too soon', null, 100, 0)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000001')
  ),
  '55000', null,
  'create is rejected while historical recalculation is pending'
);
select throws_ok(
  format(
    $$select public.delete_ledger_transaction(%s, %L, %s)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000001'),
    (select id from phase2_tx where label = 'A'),
    (select version from public.ledger_transactions
     where id = (select id from phase2_tx where label = 'A'))
  ),
  '55000', null,
  'delete is rejected while historical recalculation is pending'
);
select throws_ok(
  format(
    $$select public.update_ledger_transaction(%s, %L, %s, '2026-03-01', 'Opening bill', null, 600000, 0, null)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000001'),
    (select id from phase2_tx where label = 'A'),
    (select version from public.ledger_transactions
     where id = (select id from phase2_tx where label = 'A'))
  ),
  '55000', null,
  'date and amount edits are rejected while a staged recalculation is already open'
);
select is(
  (
    with prior as (
      select revision
      from public.recalculation_state
      where owner_id = '21000000-0000-4000-8000-000000000001'
    )
    select call.result ->> 'outcome'
    from prior
    cross join lateral (
      select public.restore_ledger_transaction(
        prior.revision,
        (select id from phase2_tx where label = 'B'),
        (select version from public.ledger_transactions
         where id = (select id from phase2_tx where label = 'B')),
        'include_in_balance'
      ) as result
    ) as call
    where (call.result ->> 'revision')::bigint = prior.revision
  ),
  'blocked',
  'include-in-balance restore is blocked while recalculation is pending and does not consume the revision'
);
select is(
  (select result ->> 'outcome'
   from (
     select public.update_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000001'),
       (select id from phase2_tx where label = 'A'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'A')),
       '2026-03-01',
       'Revised bill',
       'INV-1',
       500000,
       0,
       null
     ) as result
   ) as metadata),
  'metadata_while_pending',
  'description and invoice edits apply to the staged row while recalculation is pending'
);
select is(
  (select description from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'A')),
  'Opening bill',
  'metadata edited during recalculation does not change the confirmed description yet'
);
select is(
  (select description from public.staged_transactions
   where id = (select id from phase2_tx where label = 'A')),
  'Revised bill',
  'metadata edited during recalculation is stored on the staged snapshot'
);

select is(
  (select result ->> 'outcome'
   from (
     select public.confirm_ledger_recalculation(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000001')
     ) as result
   ) as confirmed),
  'confirmed',
  'confirm applies the staged historical recalculation'
);
select is(
  (select billed_paise from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'A')),
  500000::bigint,
  'confirm copies the staged amount onto the same confirmed id'
);
select is(
  (select description from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'A')),
  'Revised bill',
  'confirm copies staged metadata onto the same confirmed id'
);
select is(
  (select count(*)::integer from public.staged_transactions
   where owner_id = '21000000-0000-4000-8000-000000000001'),
  0,
  'confirm removes the staged snapshot after applying it'
);
select is(
  (select transaction_id from public.attachments where id = 'p-att-1'),
  (select id from phase2_tx where label = 'A'),
  'confirm preserves the attachment relationship'
);
select is(
  (select count(*)::integer
   from public.audit_events
   where transaction_id = (select id from phase2_tx where label = 'A')
     and event_type = 'transaction_created'),
  1,
  'confirm preserves the original audit relationship'
);
select is(
  (select count(*)::integer
   from phase2_identity as identity
   join public.ledger_transactions as transaction_row using (id)
   where transaction_row.sequence = identity.sequence
     and transaction_row.created_at = identity.created_at),
  2,
  'confirm preserves transaction sequence and created_at'
);
select is(
  (select version from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'B')),
  2::bigint,
  'confirm does not bump the version of a row whose staged values did not change'
);
select is(
  array(
    select sum(paid_paise - billed_paise) over (
      order by tx_date, created_at, sequence
    )::bigint
    from public.ledger_transactions
    where owner_id = '21000000-0000-4000-8000-000000000001'
      and deleted_at is null
      and inclusion_status = 'included'
    order by tx_date, created_at, sequence
  ),
  array[-500000::bigint, -475000::bigint],
  'confirmed running balances follow chronological previous plus paid minus billed'
);
select is(
  (select summary_note from public.audit_events
   where owner_id = '21000000-0000-4000-8000-000000000001'
     and event_type = 'balance_recalculation_completed'
   order by sequence desc
   limit 1),
  'Verified Supplier Credit Balance: -' || chr(8377) || '4,750.00',
  'confirm records the verified supplier credit balance'
);

select throws_ok(
  format(
    $$select public.update_ledger_transaction(%s, %L, 1, '2026-03-01', 'Stale', null, 500000, 0, null)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000001'),
    (select id from phase2_tx where label = 'A')
  ),
  '40001', null,
  'a stale transaction version changes nothing'
);
select is(
  (select description from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'A')),
  'Revised bill',
  'the stale version rejection leaves the confirmed description in place'
);
select throws_ok(
  format(
    $$select public.update_ledger_transaction(0, %L, %s, '2026-03-01', 'Stale revision', null, 500000, 0, null)$$,
    (select id from phase2_tx where label = 'A'),
    (select version from public.ledger_transactions
     where id = (select id from phase2_tx where label = 'A'))
  ),
  '40001', null,
  'a stale ledger revision is rejected after another mutation committed'
);

select is(
  (select result ->> 'outcome'
   from (
     select public.delete_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000001'),
       (select id from phase2_tx where label = 'B'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'B'))
     ) as result
   ) as deleted),
  'deleted',
  'soft delete removes the latest active row from the balance'
);
select is(
  (select last_verified_resulting_paise from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'B')),
  -475000::bigint,
  'soft delete stores the server-computed resulting balance'
);
select throws_ok(
  format(
    $$select public.delete_ledger_transaction(%s, %L, %s)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000001'),
    (select id from phase2_tx where label = 'B'),
    (select version from public.ledger_transactions
     where id = (select id from phase2_tx where label = 'B'))
  ),
  '55000', null,
  'a transaction cannot be soft-deleted twice'
);
select is(
  (select result ->> 'outcome'
   from (
     select public.restore_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000001'),
       (select id from phase2_tx where label = 'B'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'B')),
       'include_in_balance'
     ) as result
   ) as restored),
  'included_verified',
  'restoring the latest row returns it to the confirmed balance immediately'
);
select is(
  (select result ->> 'outcome'
   from (
     select public.update_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000001'),
       (select id from phase2_tx where label = 'B'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'B')),
       '2026-02-01',
       'Part payment note',
       null,
       0,
       25000,
       null
     ) as result
   ) as moved),
  'pending',
  'moving a transaction before an earlier active row is staged'
);
select is(
  (select tx_date from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'B')),
  '2026-03-03'::date,
  'the confirmed date stays put until the staged date move is confirmed'
);
select lives_ok(
  format(
    $$select public.confirm_ledger_recalculation(%s)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000001')
  ),
  'the staged date move can be confirmed'
);
select is(
  array(
    select sum(paid_paise - billed_paise) over (
      order by tx_date, created_at, sequence
    )::bigint
    from public.ledger_transactions
    where owner_id = '21000000-0000-4000-8000-000000000001'
      and deleted_at is null
      and inclusion_status = 'included'
    order by tx_date, created_at, sequence
  ),
  array[25000::bigint, -475000::bigint],
  'after the date move, running balances follow the new chronological order'
);
select is(
  (select result ->> 'outcome'
   from (
     select public.update_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000001'),
       (select id from phase2_tx where label = 'A'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'A')),
       (select tx_date from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'A')),
       'Revised bill',
       'INV-1',
       500000,
       0,
       '[]'::jsonb
     ) as result
   ) as removed),
  'verified',
  'clearing attachments updates metadata without staging a balance recalculation'
);
select is(
  (select count(*)::integer from public.attachments where id = 'p-att-1'),
  0,
  'the attachment row is removed with the transaction id'
);
select is(
  (select count(*)::integer from public.audit_events
   where attachment_id = 'p-att-1'
     and event_type in ('invoice_attachment_added', 'invoice_attachment_removed')),
  2,
  'attachment removal keeps both the added and removed audit events'
);
select is(
  (select array_agg(sequence order by sequence)
   from public.ledger_transactions
   where owner_id = '21000000-0000-4000-8000-000000000001'),
  array[1::bigint, 2::bigint],
  'concurrent sequence allocation cannot leave gaps or reuse values across creates'
);
select is(
  (select array_agg(audit_row.sequence order by audit_row.sequence)
   from public.audit_events as audit_row
   where audit_row.owner_id = '21000000-0000-4000-8000-000000000001'),
  (select array_agg(series.sequence)
   from generate_series(
     1,
     (select count(*) from public.audit_events
      where owner_id = '21000000-0000-4000-8000-000000000001')
   ) as series(sequence)),
  'audit sequences allocated under the owner lock stay contiguous'
);

-- Owner Q: partial snapshot rejection, discard, reference restore, and staged include.
select set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000002', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"21000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$select public.bootstrap_ledger_owner()$$,
  'owner Q can bootstrap an isolated ledger'
);
insert into phase2_tx (label, id)
select 'QA', result ->> 'transactionId'
from (
  select public.create_ledger_transaction(
    0, '2026-04-01', 'Q bill A', null, 10000, 0, '[]'::jsonb
  ) as result
) as created;
insert into phase2_tx (label, id)
select 'QB', result ->> 'transactionId'
from (
  select public.create_ledger_transaction(
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000002'),
    '2026-04-02', 'Q bill B', null, 20000, 0, '[]'::jsonb
  ) as result
) as created;
insert into phase2_tx (label, id)
select 'QC', result ->> 'transactionId'
from (
  select public.create_ledger_transaction(
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000002'),
    '2026-04-03', 'Q payment C', null, 0, 5000, '[]'::jsonb
  ) as result
) as created;
select lives_ok(
  format(
    $$select public.delete_ledger_transaction(%s, %L, %s)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000002'),
    (select id from phase2_tx where label = 'QC'),
    (select version from public.ledger_transactions
     where id = (select id from phase2_tx where label = 'QC'))
  ),
  'owner Q can soft-delete the latest payment'
);
select lives_ok(
  format(
    $$select public.update_ledger_transaction(%s, %L, %s, '2026-04-01', 'Q bill A', null, 15000, 0, null)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000002'),
    (select id from phase2_tx where label = 'QA'),
    (select version from public.ledger_transactions
     where id = (select id from phase2_tx where label = 'QA'))
  ),
  'owner Q stages an earlier amount edit'
);

reset role;
delete from public.staged_transactions
where owner_id = '21000000-0000-4000-8000-000000000002'
  and id = (select id from phase2_tx where label = 'QB');
select set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000002', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"21000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  format(
    $$select public.confirm_ledger_recalculation(%s)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000002')
  ),
  '55000', null,
  'confirm rejects a staged snapshot that drops a confirmed transaction id'
);
select is(
  (select result ->> 'outcome'
   from (
     select public.discard_ledger_recalculation(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000002')
     ) as result
   ) as discarded),
  'discarded',
  'discard drops the partial staged snapshot'
);
select is(
  (select billed_paise from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'QA')),
  10000::bigint,
  'discard leaves the confirmed historical amount unchanged'
);
select is(
  (select deleted_at is not null from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'QC')),
  true,
  'discard leaves the soft-deleted transaction deleted'
);
select is(
  (select result ->> 'outcome'
   from (
     select public.restore_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000002'),
       (select id from phase2_tx where label = 'QC'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'QC')),
       'reference_only'
     ) as result
   ) as reference_restore),
  'reference_only',
  'reference restore returns the row without putting it back in the balance'
);
select is(
  (select inclusion_status from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'QC')),
  'excluded_reference',
  'reference restore marks the confirmed row excluded from balance'
);
select is(
  (select coalesce(sum(paid_paise - billed_paise), 0)
   from public.ledger_transactions
   where owner_id = '21000000-0000-4000-8000-000000000002'
     and deleted_at is null
     and inclusion_status = 'included'),
  -30000::numeric,
  'reference restore does not change the active outstanding balance'
);
select lives_ok(
  format(
    $$select public.delete_ledger_transaction(%s, %L, %s)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000002'),
    (select id from phase2_tx where label = 'QA'),
    (select version from public.ledger_transactions
     where id = (select id from phase2_tx where label = 'QA'))
  ),
  'owner Q can soft-delete the earliest bill'
);
select is(
  (select result ->> 'outcome'
   from (
     select public.restore_ledger_transaction(
       (select revision from public.recalculation_state
        where owner_id = '21000000-0000-4000-8000-000000000002'),
       (select id from phase2_tx where label = 'QA'),
       (select version from public.ledger_transactions
        where id = (select id from phase2_tx where label = 'QA')),
       'include_in_balance'
     ) as result
   ) as include_pending),
  'included_pending',
  'restoring an earlier bill into a later active balance is staged'
);
select is(
  (select deleted_at is not null from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'QA')),
  true,
  'a staged include restore keeps the confirmed row deleted until confirm'
);
select lives_ok(
  format(
    $$select public.confirm_ledger_recalculation(%s)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000002')
  ),
  'owner Q can confirm the staged include restore'
);
select is(
  (select deleted_at is null and inclusion_status = 'included'
   from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'QA')),
  true,
  'confirm applies the staged restore onto the original transaction id'
);
select is(
  (select inclusion_status from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'QC')),
  'excluded_reference',
  'confirm keeps the reference-only row excluded'
);
select is(
  (select count(*)::integer from public.ledger_transactions
   where id in (select id from phase2_tx where label in ('QA', 'QB', 'QC'))),
  3,
  'staged restore and confirm do not replace transaction ids'
);

select set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000001', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"21000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
set local role authenticated;
select is(
  (select count(*)::integer from public.ledger_transactions
   where id = (select id from phase2_tx where label = 'QA')),
  0,
  'owner P cannot read owner Q transactions through RLS'
);
select throws_ok(
  format(
    $$select public.delete_ledger_transaction(%s, %L, 1)$$,
    (select revision from public.recalculation_state
     where owner_id = '21000000-0000-4000-8000-000000000001'),
    (select id from phase2_tx where label = 'QA')
  ),
  'P0002', null,
  'owner P cannot delete owner Q transactions through an RPC'
);

reset role;
select throws_ok(
  format(
    $$update public.ledger_transactions set sequence = sequence + 10 where id = %L$$,
    (select id from phase2_tx where label = 'A')
  ),
  '55000', null,
  'confirmed sequence cannot be rewritten during recalculation'
);
select throws_ok(
  format(
    $$insert into public.staged_transactions (
        id, owner_id, sequence, tx_date, created_at, billed_paise, paid_paise
      )
      select id, owner_id, sequence + 50, tx_date, created_at, billed_paise, paid_paise
      from public.ledger_transactions where id = %L$$,
    (select id from phase2_tx where label = 'A')
  ),
  '23514', null,
  'a staged row cannot claim a different sequence from its confirmed transaction'
);
select throws_ok(
  $$insert into public.attachments (
      id, owner_id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at
    ) values (
      'p-att-dup-1', '21000000-0000-4000-8000-000000000001',
      (select id from phase2_tx where label = 'A'),
      'one.png', 'image/png', 10,
      '21000000-0000-4000-8000-000000000001/attachments/same.png', now()
    ), (
      'p-att-dup-2', '21000000-0000-4000-8000-000000000001',
      (select id from phase2_tx where label = 'B'),
      'two.png', 'image/png', 10,
      '21000000-0000-4000-8000-000000000001/attachments/same.png', now()
    )$$,
  '23505', null,
  'an owner cannot store two attachment rows at the same object path'
);
select throws_ok(
  $$delete from public.ledger_transactions
    where owner_id = '21000000-0000-4000-8000-000000000001'$$,
  '55000', null,
  'confirmed ledger rows still cannot be hard-deleted'
);
select throws_ok(
  $$update public.audit_events
    set summary_note = 'tampered'
    where owner_id = '21000000-0000-4000-8000-000000000001'
      and event_type = 'transaction_created'$$,
  '55000', null,
  'audit events remain immutable after transactional RPCs append them'
);

select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok(
  $$select public.create_ledger_transaction(0, '2026-01-01', 'Anon', null, 100, 0)$$,
  '42501', null,
  'anonymous callers cannot create ledger transactions'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);
set local role service_role;
select throws_ok(
  $$select public.create_ledger_transaction(0, '2026-01-01', 'No user', null, 100, 0)$$,
  '42501', null,
  'service_role cannot write a ledger without a verified user'
);
select throws_ok(
  $$insert into public.ledger_transactions (
      id, owner_id, sequence, tx_date, created_at, billed_paise, paid_paise
    ) values (
      'service-direct', '21000000-0000-4000-8000-000000000003', 1,
      '2026-01-01', now(), 100, 0
    )$$,
  '42501', null,
  'service_role still has no direct ledger insert'
);

reset role;
select set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000003', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"21000000-0000-4000-8000-000000000003","role":"authenticated"}',
  true
);
set local role authenticated;
select lives_ok(
  $$select public.bootstrap_ledger_owner()$$,
  'owner R bootstraps before a service-role mutation'
);
reset role;
select set_config('request.jwt.claim.sub', '21000000-0000-4000-8000-000000000003', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"21000000-0000-4000-8000-000000000003","role":"service_role"}',
  true
);
set local role service_role;
select is(
  (public.create_ledger_transaction(
    0, '2026-05-01', 'Service entry', null, 100, 0
  ) ->> 'sequence')::bigint,
  1::bigint,
  'service_role creates a transaction only through the audited RPC'
);

select * from finish();
rollback;
