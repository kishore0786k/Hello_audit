# Supplier Ledger Supabase foundation

This directory contains the Phase 1 PostgreSQL schema, the Phase 1.2 integrity
hardening migration, and database tests. These migrations do not import or alter
the existing SQLite database. The original foundation migration is retained;
hardening is applied by the next migration in sequence.

## Apply and test locally

Use a local Supabase stack only:

1. Install the Supabase CLI and Docker Desktop.
2. From the repository root, run these commands in order:

   ```powershell
   supabase start
   supabase db reset --local
   supabase test db --local
   ```

   `db reset --local` discards local database state and reapplies every local
   migration. Use it only with the disposable local stack. Require every pgTAP
   assertion to pass.

Do not run `supabase db reset` against a linked/remote project. Do not link or
push this migration to production as part of Phase 1.

The SQL tests create temporary Auth users and rows, impersonate `anon`,
`authenticated`, and `service_role`, then roll the transaction back. They cover
owner isolation even with temporary broad permissive policies, anonymous denial
on all nine tables, service-role bypass, bootstrap behavior, amount/path/MIME/size
constraints, foreign keys, lifecycle rules, balance ordering, staged-versus-
confirmed values, audit immutability, and stale-revision rejection. The pgTAP
suite also checks the Storage policy definitions. Before any hosted setup, test
upload, list, download, move/update, and delete through the local Storage API
with two Auth users; never seed or edit `storage.objects` directly.

## Owner bootstrap and future ledger RPC contract

After sign-in, the client may call `public.bootstrap_ledger_owner()` once. It
derives the owner from `auth.uid()`, creates the default `app_settings` and
`recalculation_state` rows in one transaction, and is safe to repeat. Anonymous
users cannot call it. The rest of the tables continue to have no direct client
write grants.

Future mutation RPCs must follow this contract:

1. Authenticate the caller and derive the owner from the verified user context.
   If a trusted server uses a secret/service key, it must validate the caller
   itself because that role bypasses RLS. `service_role` has read access but no
   direct DML grants on the nine owner tables; it must call an audited public
   `SECURITY DEFINER` RPC for writes.
2. In the same PostgreSQL transaction as the mutation, call
   `private.begin_ledger_mutation(owner_id, expected_revision)`. It locks the
   owner state row and compares the expected revision. A missing bootstrap row
   is an error; a stale revision raises SQLSTATE `40001`.
3. Use the returned next transaction/audit sequence values and append all audit
   events in that same transaction. Allocate additional audit events by adding
   their row offset to the returned start value. The row lock is held until the
   outer RPC commits or rolls back, so concurrent ledger RPCs serialize.
4. Update or insert committed rows by their existing IDs. The database blocks
   hard deletes and truncation of the confirmed ledger. Audit and attachment
   foreign keys preserve those relationships; represent deletion with
   `deleted_at`. In the same transaction, update recalculation state once and
   set its revision to the helper's returned `new_revision` while applying
   pending-state changes.
5. Keep the helper schema `private` out of the Supabase Data API exposed schemas.
   Local config exposes only `public`, `storage`, and `graphql_public`; verify the
   hosted Dashboard uses the same allowlist. Only audited public RPCs should be
   callable by the application.

The recalculation-state trigger rejects updates that do not advance `revision`
by exactly one and sets `updated_at`; the private helper locks and compares the
old revision, then returns the one revision the outer RPC must commit. The
transaction update trigger advances its row `version`. Keep these operations,
ledger writes, and audit inserts in one transaction. The helper does not replace
the business rules for pending recalculation, attachment changes, or audit event
construction.

Attachment metadata must use exactly
`<owner-uuid>/attachments/<single opaque filename>`. A database constraint binds
the path to `owner_id`; restrictive Storage policies bind the object path to the
authenticated user and remain effective even if a broad permissive Storage
policy is added. The bucket remains private with a 10 MiB limit and the supported
image MIME types.

Backup and Drive states now reject inconsistent terminal/retry combinations:
completed backups need a completion timestamp, checksum, and non-empty storage
prefix; Drive `idle`,
`pending`, `processing`, and `retry_wait` states must agree with revisions,
leases, and retry times. Failed or auth-required Drive work remains pending until
the completed revision catches up or an operator retries it.

## Single-owner Auth setup

`config.toml` disables public sign-ups and anonymous sign-in. Create the one
owner account manually in the Supabase Auth dashboard after creating a dedicated
development project. The migrations contain no Supabase URL, project reference,
password, service-role key or Google OAuth credential.

The tables grant authenticated users read access only, scoped by `auth.uid()`.
Direct client and service-role table writes are intentionally withheld until
audited transactional RPCs are added. Never put a service-role key or Google refresh token in
browser/Electron code. The local config does not change Auth settings in a hosted
project; disable public signup and provision the single owner manually in the
Supabase Dashboard.
