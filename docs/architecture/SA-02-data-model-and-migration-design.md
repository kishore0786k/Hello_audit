# SA-02 — Supplier Ledger Data Model and Migration Design

**Status:** Final design incorporating the confirmed business decisions below.
**Scope:** Architecture and migration design only. This document does not claim that the proposed schemas, RPCs, synchronization, purge jobs, or Google projections exist in the application.

## 1. Confirmed business decisions

1. This is a single-user application with one personal ledger. Do not add workspaces, team membership or shared-ledger behavior.
2. Supabase PostgreSQL is the authoritative cloud ledger. Electron SQLite supports offline CRUD and synchronizes bidirectionally.
3. The last mutation accepted by the server wins. Server versions and acceptance order decide conflicts; device clocks do not.
4. When a stale offline update replaces a newer cloud value, notify the user and preserve the replaced values in audit history.
5. The operational transaction databases are intended to start empty. No historical transaction import is required. The repository contains a SQLite sample database with two sample transaction rows; the owner confirmed those are sample data and need no migration. This file was not changed.
6. Deleted transactions and invoice attachments remain recoverable for 30 days. Audit history is deleted with the transaction after 30 days. The retention interval starts at the server-recorded deletion timestamp.
7. After permanent deletion, reject expired offline operations so old devices cannot recreate deleted records.
8. Electron may start offline without signing in. Ask permission before the first upload of offline records. A declined upload leaves local records intact and asks again later. After approval, synchronization runs automatically.
9. Sign-out locks local data without deleting it. Preserve device creation timestamps and separately record server acceptance timestamps.
10. Show `Pending`, `Synchronized` and `Failed` states for cloud synchronization, with retry behavior.
11. One Google account may be connected. Disconnect pauses pending jobs and leaves existing Sheets/Drive resources untouched. Reconnecting the same account resumes jobs automatically. A different account gets new resources; old files remain untouched.
12. Background synchronization and deletion run automatically. Supabase Storage remains canonical; Google Sheets and Drive are downstream projections.

## 2. Repository evidence and current-state boundary

The SA-01 assessment was completed in the conversation, but `docs/architecture/SA-01` is not present in the repository. The current source and migrations were rechecked for this design. These are observed implementation facts, not target capabilities:

| Area | Current repository evidence | Assessment |
|---|---|---|
| SQLite | `lib/db.ts` defines the active table set and local file location. The repository’s sample `data/supplier-ledger.db` was opened with a read-only, WAL-aware SQLite connection. | The sample contains 2 transaction rows, 0 staged rows, 1 recalculation-state row, 2 audit rows and 0 attachment rows. The owner confirmed the transaction rows are sample data and no migration is needed. No row values were read. |
| Recalculation tables | Read-only SQLite catalog/column/count queries found `staged_transactions` with 0 rows and `recalculation_state` with 1 row. The staged table columns are `id`, `sequence`, `tx_date`, `created_at`, `description`, `invoice_reference`, `billed_paise`, `paid_paise`, `deleted_at`, `last_verified_resulting_paise`, `inclusion_status`, `restored_at`; recalculation state has `id`, `pending`, `pending_from_date`, `pending_edited_ids_json`. No transaction or state values were read. | The checked-in initializer unconditionally drops both tables at [`lib/db.ts:44`](/C:/Users/kisho/Downloads/Hello_audit/lib/db.ts:44). Never run that initializer as part of inspection. Implement a versioned migration that classifies staged work and does not silently discard it. The sample file itself remains untouched. |
| PostgreSQL | Current migrations create `transactions`, `attachments`, `audit_events` and `app_settings`. Transaction IDs are UUIDs; there are no record versions, owner cursors, sync receipts or Google resource tables. | Cloud CRUD exists, but not bidirectional synchronization. |
| Supabase documentation | `supabase/README.md` describes nine tables, recalculation helpers and pgTAP coverage. The checked-in migrations define four application tables, and `supabase/tests` contains no test files. | Treat the migrations and implementation as evidence; reconcile the README during SA-02 implementation. |
| Attachments | Cloud mode uses private Supabase Storage. Electron SQLite mode stores files locally. | There is no local-to-Supabase or Supabase-to-Drive attachment synchronization. |
| Google | Browser and Electron code support OAuth and ZIP backup upload. | There is no Sheets projection, per-user workbook mapping, or durable per-user Drive attachment synchronization. |
| Tests | SA-01 reported the application unit suite passing. No PostgreSQL test files were present in `supabase/tests`. | Unit results do not verify RLS, PostgreSQL transactions, Storage policies, worker retries or multi-session synchronization. |

The current runtime chooses SQLite or Supabase; it does not maintain both as local and cloud copies. The approved design changes that Electron behavior. No existing feature should be described as offline synchronization until the implementation and its end-to-end tests exist. The active SQLite file and its WAL/SHM companions were hashed before and after read-only inspection; the hashes did not change. Hosted Supabase was not accessed.

## 3. Target architecture

```mermaid
flowchart LR
  Web[Web user] --> WebAPI[Authenticated Next.js APIs]
  WebAPI --> PG[(Supabase PostgreSQL<br/>authoritative ledger)]
  WebAPI --> Storage[(Private Supabase Storage<br/>canonical invoice files)]

  Desktop[Electron user] <--> LocalDB[(Persistent SQLite<br/>owner-partitioned local ledger)]
  LocalDB --> LocalOutbox[Local transactional outbox]
  LocalOutbox --> SyncAPI[Authenticated sync API]
  SyncAPI <--> PG
  PG --> ChangeFeed[Owner-scoped change feed]
  ChangeFeed --> LocalDB

  PG --> IntegrationOutbox[Durable integration outbox]
  IntegrationOutbox --> Worker[Retryable server-side worker]
  Worker --> Sheets[User's Google Sheets workbook]
  Worker --> Drive[User's Drive attachment folder]
  Storage --> Worker
```

PostgreSQL owns accepted financial values, versions, audit history and sync cursors. SQLite is a durable client replica that accepts offline changes and queues them. Google Sheets and Drive receive one-way projections. Neither Google product writes financial values back to PostgreSQL.

Electron starts and opens its single local ledger without a Supabase session. A later sign-in enables an initial-upload preflight. The user must approve before the first upload of offline records; declining leaves the records local and pending. After approval, authenticated synchronization resumes automatically. Sign-out locks the local profile and pauses network operations without deleting SQLite data.

## 4. Proposed entity relationship model

This is the proposed logical PostgreSQL model. `auth.users` is the Supabase identity table. Each owner has one personal ledger and at most one active Google connection.

```mermaid
erDiagram
  AUTH_USERS ||--|| OWNER_SYNC_STATE : owns
  AUTH_USERS ||--o{ SYNC_DEVICES : uses
  AUTH_USERS ||--o{ TRANSACTIONS : owns
  AUTH_USERS ||--o{ APP_SETTINGS : configures
  AUTH_USERS ||--o{ SYNC_OPERATION_RECEIPTS : submits
  AUTH_USERS ||--o{ GOOGLE_CONNECTIONS : connects
  AUTH_USERS ||--o{ INITIAL_UPLOAD_CONSENTS : authorizes
  AUTH_USERS ||--o{ PURGE_JOBS : owns
  AUTH_USERS ||--o{ EXPIRED_RECORD_GUARDS : blocks

  TRANSACTIONS ||--o{ ATTACHMENTS : has
  TRANSACTIONS ||--o{ AUDIT_EVENTS : records
  OWNER_SYNC_STATE ||--o{ SYNC_CHANGE_BATCHES : sequences
  SYNC_OPERATION_RECEIPTS ||--o| SYNC_CHANGE_BATCHES : produces
  PURGE_JOBS ||--o{ PURGE_JOB_ITEMS : contains

  GOOGLE_CONNECTIONS ||--|| GOOGLE_RESOURCES : provisions
  GOOGLE_CONNECTIONS ||--o{ DRIVE_ATTACHMENT_MAPPINGS : owns
  ATTACHMENTS ||--o{ DRIVE_ATTACHMENT_MAPPINGS : mirrors
  GOOGLE_CONNECTIONS ||--o{ INTEGRATION_OUTBOX : receives

  AUTH_USERS {
    uuid id PK
  }
  TRANSACTIONS {
    uuid id PK
    uuid owner_id FK
    bigint ledger_sequence
    bigint server_version
    date tx_date
    bigint billed_paise
    bigint paid_paise
    timestamptz deleted_at
    timestamptz purge_after
  }
  ATTACHMENTS {
    uuid id PK
    uuid owner_id FK
    uuid transaction_id FK
    text sha256
    text storage_path
    bigint server_version
    timestamptz deleted_at
    timestamptz purge_after
  }
  AUDIT_EVENTS {
    uuid id PK
    uuid owner_id FK
    uuid transaction_id
    uuid operation_id
    timestamptz timestamp
  }
  OWNER_SYNC_STATE {
    uuid owner_id PK
    bigint next_cursor
  }
  SYNC_DEVICES {
    uuid owner_id FK
    uuid device_id
    bigint acknowledged_cursor
  }
  SYNC_OPERATION_RECEIPTS {
    uuid owner_id FK
    uuid operation_id
    text payload_hash
    jsonb result
  }
  INITIAL_UPLOAD_CONSENTS {
    uuid owner_id FK
    uuid device_id
    timestamptz approved_at
    integer record_count
  }
  PURGE_JOBS {
    uuid id PK
    uuid owner_id FK
    text status
    timestamptz requested_at
  }
  PURGE_JOB_ITEMS {
    uuid purge_job_id FK
    uuid entity_id
    text destination
    text external_locator
    text status
  }
  EXPIRED_RECORD_GUARDS {
    uuid owner_id FK
    uuid entity_id
    bigint final_version
    timestamptz purged_at
  }
  SYNC_CHANGE_BATCHES {
    uuid owner_id FK
    bigint cursor
    uuid operation_id
    jsonb change_set
  }
  GOOGLE_CONNECTIONS {
    uuid id PK
    uuid owner_id FK
    text google_subject
    text secret_reference
    text status
  }
  GOOGLE_RESOURCES {
    uuid connection_id FK
    text spreadsheet_id
    text attachments_folder_id
  }
  DRIVE_ATTACHMENT_MAPPINGS {
    uuid connection_id FK
    uuid attachment_id FK
    text drive_file_id
    text sha256
    text status
  }
  INTEGRATION_OUTBOX {
    uuid id PK
    uuid owner_id FK
    text destination
    text aggregate_id
    bigint aggregate_version
    text status
  }
```

`INTEGRATION_OUTBOX` uses an aggregate type and ID, so it is a polymorphic queue and cannot have a conventional foreign key to both transactions and attachments. The worker must validate the owner and aggregate before processing. `AUDIT_EVENTS.transaction_id` also needs a purge-compatible policy; see §9.

## 5. Proposed SQLite schema specification

SQLite retains the existing ledger fields and adds identity binding, server version knowledge and queued operations. IDs remain SQLite `TEXT` so UUIDs can be used without a SQLite type change. This is a single local profile, not a multi-user database.

### `transactions`

- Primary key: `id`; UUID text for all newly created records.
- `local_profile_id` references the one local profile. `cloud_owner_id` is nullable until the user signs in; after binding, all records and sync operations are scoped to that one Supabase owner.
- `ledger_sequence`: stable server-assigned per-owner ordering value; maintain a local provisional sequence for offline display.
- Existing business fields, including legacy `inclusion_status`, `last_verified_resulting_paise` and `restored_at` where the selected local migration retains those rules: `tx_date`, device creation timestamp, description, invoice reference, billed paise, paid paise and `deleted_at`.
- `device_created_at` is captured once on device and preserved. `server_accepted_at` is filled by the server and is a separate field.
- `server_version`: last version confirmed by PostgreSQL; nullable for a never-synced local create.
- `local_revision`: local increment for each local edit; not authoritative outside this SQLite database.
- `server_updated_at`, `deleted_by`, and `purge_after` mirror server values after sync. A local tombstone cannot be restored after its known server deadline without a successful server check.
- `sync_status`: `Pending`, `Synchronized` or `Failed`; retry metadata stays local and does not replace the server version.
- Financial amounts remain integer paise and keep current range/nonzero constraints.

### `attachments`

- Primary key UUID `id`, local profile reference and FK to `transactions`.
- UUID `id`; existing filename, MIME type, size and creation timestamp.
- `sha256`, local file path, canonical Supabase `storage_path`, storage status and Drive status.
- `server_version`, `device_created_at`, `server_accepted_at`, `deleted_at`, `purge_after`, retry count, next retry time and sanitized last error.
- Never store attachment bytes in transaction JSON or outbox payloads.

### `audit_events`

- Composite owner-scoped key or unique `(owner_id, id)`; UUID event ID for new events.
- Existing event type, timestamp, snapshot and changes fields.
- `operation_id`, `origin_device_id`, `server_event_id`, `server_version`, `device_created_at`, `server_accepted_at` and `sync_status`.
- Locally created events remain pending until the server accepts the operation and returns its authoritative event ID. Existing local audit rows are not fabricated or silently re-authored.

### `sync_outbox`

- UUID `operation_id` primary key; local profile, bound cloud owner when available, local queue sequence, entity type/ID, action, base server version, payload, device creation time, status, attempts and retry time.
- Payload contains only the changed ledger values and attachment references, never raw file bytes or local filesystem paths sent to the server.
- States: `queued`, `sending`, `retry_wait`, `acknowledged`, `blocked`, `expired`.
- Parent/child operations use local queue order: transaction create/update must be accepted before its attachment metadata operation.

### `local_profile`, `sync_state`, and migration support

- `local_profile`: exactly one local profile with stable profile/device IDs, nullable `bound_owner_id`, upload-consent state, persistent `lock_reason` (`none` or `signed_out`) and schema version. A first install may open unbound offline; after explicit sign-out, app restarts remain locked until the bound owner signs in again.
- `sync_state`: last fully committed pull cursor, last successful synchronization and aggregate `Pending`/`Synchronized`/`Failed` status.
- `sync_devices`: server-side record of the owner/device identity, acknowledged cursor, last seen and revocation state.
- `schema_migrations`: applied migration ID/checksum. Startup must not drop tables or rebuild populated tables implicitly.
- `legacy_id_map`: optional migration-only map from source installation/entity/old text ID to canonical UUID. No transaction import is needed for the confirmed initial cloud setup. A future upgrade must use an explicit source map rather than guessing duplicate records.
- Local queries use the single `local_profile_id`; after binding, every push must match `local_profile.bound_owner_id` and the authenticated Supabase owner. A different account cannot read or upload the profile.
- Sign-out sets the local profile to locked and stops authenticated sync. It does not delete SQLite rows, files, outbox entries or the owner binding.

Offline writes are permitted before sign-in. When the owner later signs in, the app shows an initial-upload summary and requires affirmative consent before sending those records. Declining stores a local declined state, preserves all records and outbox entries, and prompts again later. Approval is recorded against the bound owner and makes subsequent synchronization automatic.

## 6. Proposed PostgreSQL schema specification

### Core ledger tables

**`transactions`**

- `id uuid primary key`, `owner_id uuid not null references auth.users`.
- `ledger_sequence bigint not null`; unique `(owner_id, ledger_sequence)`.
- Current transaction fields: date, device creation timestamp, description, invoice reference and integer paise amounts with current limits. Store `server_accepted_at` separately and set it on first acceptance; neither timestamp controls conflict precedence.
- `server_version bigint not null`; starts at 1 and increments on every accepted transaction update, delete or restore.
- Server-controlled `updated_at`; immutable `device_created_at` preserves device creation time.
- `deleted_at`, `deleted_by`, and `purge_after = deleted_at + 30 days`, assigned from server time. Client timestamps cannot change the deadline.
- Composite uniqueness `(owner_id, id)` for child foreign keys.

**`attachments`**

- UUID ID, owner ID and transaction ID with the existing owner-scoped composite FK.
- Existing filename, MIME, size, Storage path and device creation timestamp; add SHA-256, server version, server acceptance timestamp, tombstone timestamps and verified-upload state.
- Unique canonical Storage path and indexes on `(owner_id, transaction_id)` and `(owner_id, deleted_at, purge_after)`.
- Drive file IDs belong in per-connection mapping rows, not as a single attachment field, so changing an account cannot silently repoint a copy.

**`audit_events`**

- UUID ID, owner, operation ID, actor/device provenance, event type, timestamp, before/after snapshot and field changes.
- Immutable to all application clients. A narrowly scoped retention function may delete the transaction’s audit rows only when the transaction reaches its server-calculated 30-day purge deadline. Direct DELETE/UPDATE/TRUNCATE remains denied.
- Store before/after values for an overwritten version, the stale base version, accepted server version and the operation ID. Never depend only on the current transaction row to reconstruct replaced data.
- Change the current restrictive audit FK to a purge-compatible relationship (for example, explicit private-function deletion order or a controlled cascade) without weakening ordinary audit immutability. Purge of the transaction and audit rows must commit atomically.

### Synchronization tables

**`owner_sync_state`**: one row for the configured owner, with a monotonic next cursor, next ledger sequence and owner sync epoch. Mutation code locks this row to allocate values without races.

**`sync_operation_receipts`**: unique `(owner_id, operation_id)`, device ID, payload hash, final outcome, resulting version/cursor and replay result. The same ID and same payload returns the stored result. The same ID with a different hash is rejected. A database rollback must leave no partial receipt or ledger mutation. On permanent deletion, remove any financial payload/response and retain only the minimal expired-operation guard needed to reject a replay.

**`sync_change_batches`**: one row per accepted logical operation with `(owner_id, cursor)` as unique sequence, operation ID, commit time and changed entity IDs/versions/tombstone markers. Pulling pages must not split a batch. The server maintains a high-water mark for each response.

**`sync_devices`**: owner/device ID, last acknowledged cursor, last activity and revocation. A device acknowledges only after its local transaction applies the full batch.

**`sync_initial_upload_consents`**: one immutable affirmative consent receipt for the first offline-record upload, keyed by owner/device and recording timestamp and count. A decline stays local and does not authorize any upload. Once approved, later sync is automatic.

**`expired_record_guards`**: minimal `(owner_id, entity_id, final_version, purged_at)` markers with no financial or invoice fields. They reject stale create/update/restore/replay attempts after the transaction row and audit are permanently deleted.

### Google integration tables

**`google_connections`**: one active connection for the configured owner, with Google subject, account email, granted scopes, connection generation/status, timestamps and a reference to server-protected encrypted refresh-token storage. Keep prior disconnected generation metadata so old jobs cannot be redirected. RLS may expose connection status, never token material.

**`google_resources`**: one resource record per connection, storing the spreadsheet ID, Drive attachment folder ID, provisioning status and last projected cursor.

**`drive_attachment_mappings`**: unique `(connection_id, attachment_id)`, Drive file ID, mirrored content hash, projected attachment version and status. Stable attachment ID/hash metadata enables recovery after an upload succeeds but the worker loses its response.

**`integration_outbox`**: owner, destination (`sheets` or `drive`), aggregate type/ID/version, action, idempotency key, attempt count, next retry, lease, status, sanitized last error and completion time. Financial mutation, audit append, change-feed write and required projection jobs commit atomically.

**`purge_jobs` / `purge_job_items`**: durable, owner-scoped purge manifest and per-destination completion states. Before deleting database rows, capture only the IDs/paths needed to remove the canonical Storage object, Sheets row and Drive copy. Do not retain descriptions, amounts, audit snapshots or invoice bytes in this manifest. Pause Google items while disconnected; bind each item to the original connection generation.

## 7. Synchronization API contracts

These are proposed APIs; they are not present in the current repository.

### Push operations

`POST /api/sync/push`

```json
{
  "deviceId": "uuid",
  "operations": [
    {
      "operationId": "uuid",
      "entityType": "transaction",
      "entityId": "uuid",
      "action": "update",
      "baseServerVersion": 4,
      "localRevision": 7,
      "deviceCreatedAt": "2026-12-12T09:45:10.000Z",
      "payload": {
        "txDate": "2026-12-12",
        "description": "Invoice payment",
        "invoiceReference": "INV-104",
        "billedPaise": 10000,
        "paidPaise": 5000
      }
    }
  ]
}
```

The request does **not** choose `owner_id`; the server derives it from the verified session. The server processes operations in the supplied device queue order, each in its own transaction so one invalid operation does not discard unrelated accepted operations.

Each result returns `operationId`, outcome, canonical entity, server version, cursor, and audit event IDs. An overwrite result also includes `overwroteVersion` and enough non-sensitive metadata for a user notification. Replays return the original result and do not increment versions again.

### Initial upload consent

- Electron startup is local-first and does not require Supabase Auth. Local CRUD stores `deviceCreatedAt` and a `Pending` state.
- On first sign-in, bind the single local profile to the verified owner before showing the consent prompt. This is an identity binding, not a data upload. A different account cannot inspect or reuse the bound profile.
- Then `POST /api/sync/initial-upload/preflight` returns the authenticated owner’s cloud record count, local pending count, and whether initial consent is required. If local pending count is zero, no upload prompt is needed.
- If consent is required, the UI explains that those local records will be uploaded to the signed-in owner’s cloud ledger. The affirmative action calls `POST /api/sync/initial-upload/consent`; only then may first-upload operations be sent.
- A decline remains a local consent state. Do not upload records or create an affirmative server receipt. Keep all local records and queued operations, show `Pending`, and ask again at a later sign-in/session or explicit sync action.
- If the cloud unexpectedly contains records during first-upload preflight, pause the initial upload and show a mismatch. Do not silently merge or overwrite; the confirmed operational baseline is empty.
- Once approval is recorded, automatically sync future and queued operations whenever the user is authenticated and connectivity is available. A network/auth failure is not a reason to discard local work.

### Sign-out and synchronization status

- Sign-out locks the local profile and stops pushes/pulls until the owner signs in again. It does not remove local transactions, attachments, receipts or outbox rows.
- `Pending` means changes are queued, awaiting consent, offline, or waiting for retry. `Synchronized` means the local database has applied the server high-water cursor and has no unacknowledged operations. `Failed` means a retryable or user-actionable failure exists; show the reason and a Retry action.
- Retry transient failures automatically with bounded exponential backoff and jitter, then continue retrying on app startup/network recovery. Manual retry resets backoff. Permanent validation/expired-operation failures are not loop-retried; explain them and preserve an export/review path.
- Drive projection status is separate from the ledger’s three sync states.

### Pull and acknowledge

`GET /api/sync/pull?afterCursor=<cursor>&limit=<n>` returns only the authenticated owner’s complete change batches, canonical records/tombstones, `nextCursor`, `highWatermark`, and `hasMore`.

`POST /api/sync/ack` records the highest cursor fully committed in SQLite for the authenticated `(owner_id, device_id)`. It cannot acknowledge a cursor beyond the server high-water mark. If the client cursor is too old for retained changes, the server requires a full owner-scoped resnapshot before accepting pushes.

### Expired operations and full resynchronization

- If a create/update/restore references an ID in `expired_record_guards`, return HTTP `410 Gone` with stable code `record_expired`, the server purge timestamp and a required resync marker. Do not recreate the record, restore its payload, or return deleted audit values.
- Electron marks that operation `Failed` with reason “This record passed its recovery period and was permanently deleted.” It stops retrying that operation, preserves unrelated pending operations, and requests a full resynchronization.
- Full resynchronization downloads the current owner snapshot and cursor into a temporary SQLite transaction, applies it atomically, then reconciles the local outbox by entity ID. Expired operations remain blocked; operations for active IDs can resume under normal version rules.
- If a client submits the same old operation ID after the original receipt was purged, the expired record guard takes precedence and still returns `record_expired`.
- The ID guard is a minimal suppression marker (owner, opaque entity ID, final version, purge timestamp); it contains no transaction fields, attachment data or audit history. Recommended retention is indefinite: it is the smallest reliable way to reject an arbitrarily old offline operation after transaction and audit deletion.

### Bootstrap

For the new cloud ledger, authenticated setup creates owner settings and sync state with cursor 0. Electron may create local rows before sign-in; the initial upload gate then binds that one local profile to the authenticated owner only after the user approves. No historical transaction import or merge is performed. The repository’s sample SQLite file is not an operational migration source. A local schema migration still needs to be versioned and restart-safe.

## 8. Versioning, conflict notification and audit behavior

1. A client operation includes the last known `baseServerVersion` and a unique operation ID.
2. The server authenticates the owner, checks the idempotency receipt, locks the target record and owner counter, then allocates a new version and change cursor.
3. An operation based on the current version is accepted normally. If its base is stale but the target is active, the server applies the mutation as the latest server-accepted update, increments the version, and returns an `applied_over_newer` outcome.
4. The same transaction writes an immutable audit event with previous values, incoming values, the replaced version, base version, operation ID, device ID and server acceptance time. This preserves the cloud values that were overwritten.
5. Electron displays a clear notification after sync, identifies the affected transaction, and offers the user a link to its audit history. The notification is derived from the server result; it does not determine which value wins.
6. A normal edit does not implicitly clear a tombstone. An update against a deleted record returns a tombstone outcome and requires an explicit restore operation. This prevents an old queued edit from silently resurrecting a deleted transaction. The user may restore, which is then a new server-accepted mutation with a new version and audit event.
7. Preserve `device_created_at` for the exact device creation timestamp. The server separately records `server_accepted_at`; it does not replace the device timestamp. Device timestamps never decide precedence; server version and acceptance order do.

**Meaning of latest-update-wins:** the confirmed rule is interpreted as last mutation accepted by PostgreSQL. A long-delayed offline update can therefore replace a more recently edited cloud value if it arrives later. The replaced values remain in audit and the user is notified. This behavior follows the confirmation and avoids trusting device clocks.

## 9. 30-day deletion, recovery and physical purge

The deadline is computed only from the server-recorded `deleted_at`. Client clocks and device creation times cannot shorten or extend recovery. Restoring before the deadline clears the tombstone and deadline; a later delete starts a new 30-day period.

### Transaction and audit lifecycle

```mermaid
stateDiagram-v2
  [*] --> Active
  Active --> RecoverableTombstone: delete accepted
  RecoverableTombstone --> Active: restore accepted before purge
  RecoverableTombstone --> PurgeEligible: server time reaches purge_after
  PurgeEligible --> PurgeManifested: private purge function locks row
  PurgeManifested --> DatabasePurged: transaction and audit deleted atomically
  DatabasePurged --> ExternalCleanupPending: Storage / Sheets / Drive / clients remain
  ExternalCleanupPending --> CleanupComplete: all available destinations confirm
  ExternalCleanupPending --> RetryWait: transient external failure
  RetryWait --> ExternalCleanupPending: automatic retry
  ExternalCleanupPending --> PausedDisconnected: original Google account disconnected
  PausedDisconnected --> ExternalCleanupPending: same Google account reconnects
```

### Attachment lifecycle

```mermaid
stateDiagram-v2
  [*] --> CanonicalActive
  CanonicalActive --> RecoverableTombstone: attachment removed or parent deleted
  RecoverableTombstone --> CanonicalActive: restore before purge
  RecoverableTombstone --> PurgeEligible: server deadline reached
  PurgeEligible --> PurgeManifested: copy Storage and Drive locators to purge job
  PurgeManifested --> MetadataPurged: attachment and related audit deleted atomically
  MetadataPurged --> CleanupPending: local / Storage / Drive copies remain
  CleanupPending --> Purged: destinations confirm deletion
  CleanupPending --> RetryWait: destination unavailable or failed
  RetryWait --> CleanupPending: idempotent retry
  CleanupPending --> PausedDisconnected: Google disconnected
  PausedDisconnected --> CleanupPending: same Google account reconnects
```

- At the deadline, a restricted server-side purge function rechecks `deleted_at` under a row lock, copies only required external identifiers to a durable purge manifest, and in one PostgreSQL transaction deletes the transaction, its attachments metadata and its audit history. The confirmed policy is that audit history is deleted with the transaction after 30 days.
- The current audit immutability trigger blocks all deletes. The migration must preserve normal append-only behavior while allowing only the private retention function to delete an expired transaction’s audit rows. The function is not exposed to the Data API, and authenticated clients receive no direct delete grant. A general-purpose `service_role` delete is not an acceptable bypass.
- Keep only a minimal `expired_record_guards` marker after purge: owner ID, opaque entity UUID, final server version and purge timestamp. It contains no ledger fields or audit data. This makes expired operations rejectable without retaining transaction history. Operation receipts containing financial response snapshots are scrubbed at purge.
- The purge manifest/outbox stores only the transaction UUID, Storage object paths, Drive file IDs, Sheets row key, connection generation and per-destination status. No financial values, invoice bytes or audit snapshots are copied into it.
- External deletion is a saga, not one distributed transaction. Delete the canonical Supabase Storage object, Google Sheets row and Drive copy using idempotent operations; a not-found response counts as success. Remove local bytes when each Electron device receives the purge event or performs a required resnapshot.
- If Storage deletion fails, retry with exponential backoff and keep the purge job visible as failed/pending. If Google is disconnected, pause that account’s jobs. Same-account reconnect resumes them automatically; a different account never receives them. Until cleanup completes, do not report the entire distributed purge as complete.
- A disconnected or offline Electron device may retain a local copy past the server deadline because it cannot receive the purge event. Locally mark it expired when its server-supplied deadline has passed, block restoration while offline, then remove it on the next authenticated synchronization. Device clock is only a local UX hint; PostgreSQL decides whether an operation is expired.
- Preserve unrelated pending operations during resynchronization. An expired operation receives HTTP `410 record_expired`, is not retried, and cannot recreate the ID.
- A daily cleanup pass is sufficient for an eligibility deadline (the record is eligible after 30 days, not promised to be physically removed at the exact second). The job rechecks due rows every run, so missed schedules catch up. The owner can set a stricter purge latency target later if needed.

## 10. Attachment synchronization and durable projection outbox

```mermaid
stateDiagram-v2
  [*] --> LocalPending
  LocalPending --> UploadingToSupabase: online and authenticated
  UploadingToSupabase --> CanonicalVerified: upload and hash verified
  UploadingToSupabase --> StorageRetry: transient failure
  StorageRetry --> UploadingToSupabase: retry same attachment ID
  CanonicalVerified --> DrivePending: DB commit enqueues projection
  DrivePending --> UploadingToDrive: worker claims job
  UploadingToDrive --> Mirrored: Drive ID and hash stored
  UploadingToDrive --> DriveRetry: transient failure
  DriveRetry --> UploadingToDrive: retry using stable app properties
  Mirrored --> RecoverableTombstone: deletion accepted
  RecoverableTombstone --> PurgeEligible: 30 days elapsed
```

1. Electron stores the original attachment locally and computes SHA-256. It creates an attachment operation with an ID, not a file blob in the ledger outbox.
2. If this is the first upload from an offline profile, the user must approve before either ledger records or staged invoice files are uploaded. A decline preserves both locally and asks again later.
3. The file is uploaded to an owner-scoped private Supabase path. The server checks path ownership, parent transaction ownership, MIME, size and hash. Metadata becomes canonical only after verification.
4. The transaction or attachment mutation, audit event, sync cursor and Drive projection job are committed atomically in PostgreSQL. A Storage upload itself is external to that transaction, so use a pending object path and retry/cleanup state until the database commit succeeds.
5. The Drive worker uses the configured account’s attachment folder and stable attachment ID/hash metadata. After an ambiguous timeout it checks for the existing file before creating another. It records the Drive file ID only after verification.
6. The workbook contains a stable transaction row keyed by transaction UUID and clickable links to Drive copies where available. During the 30-day recovery window, a deleted transaction is marked deleted in the projection; after purge eligibility its Sheet row is removed. Spreadsheet edits are ignored as ledger inputs.
7. A per-destination outbox row tracks `pending`, `processing`, `retry_wait`, `completed`, `paused_disconnected` or `failed`, with attempt count, next retry, lease and sanitized error. Failures do not roll back PostgreSQL financial data.

## 11. Google connection lifecycle

```mermaid
stateDiagram-v2
  [*] --> NotConnected
  NotConnected --> Provisioning: OAuth consent for owner
  Provisioning --> Connected: account and resources stored
  Provisioning --> RetryProvisioning: transient API failure
  RetryProvisioning --> Provisioning: retry idempotently
  Connected --> Disconnected: user disconnects
  Disconnected --> Connected: reconnect same Google identity
  Disconnected --> ReplacementPending: user connects a different identity
  ReplacementPending --> Connected: new resources provisioned
```

- Enforce exactly one active Google connection for the configured Supabase owner. Persist Google subject and connection generation so jobs cannot be sent to a different account accidentally.
- Store OAuth refresh tokens in server-controlled encrypted storage. The renderer and packaged Electron app receive connection status, not refresh-token material.
- Provision one workbook and one attachment folder per owner/connection. Store their IDs in `google_resources`; do not infer ownership from a display name.
- On disconnect, stop claiming new jobs, pause pending jobs, revoke/delete active token material, and retain resource IDs and Drive mappings. Existing workbooks and files remain untouched.
- Reconnecting the same Google identity reuses its resource mapping and resumes paused jobs idempotently.
- Connecting a different Google identity creates a new connection generation and new workbook/folder resources. Never retarget old jobs to the new identity or delete the prior account’s files.
- A deletion or projection job queued before disconnect remains paused. It resumes only after the same identity reconnects; disconnect itself never deletes remote content.
- A different account’s new resources start with the current canonical projection. Prior account files remain untouched even if their old cleanup job is still paused.

## 12. Security and RLS requirements

- All owner data tables include `owner_id`; policy predicates use `auth.uid()`. Configure one authorized Supabase owner for this single-user deployment; public registration remains disabled. The server derives owner from the authenticated session and never trusts a request’s owner field.
- Apply owner RLS to transactions, attachments, audit, settings, sync state, devices, upload-consent receipts, operation receipts, change batches, purge markers/jobs, Google connection/resource/mapping and outbox tables.
- Deny anonymous access. Test with two authenticated users and an anonymous role. Service-role workers are trusted server code and must validate job ownership because service role bypasses RLS.
- A second Auth identity is a negative security-test fixture, not a supported second ledger user. It must not create, read or operate this deployment’s ledger.
- Revoke direct authenticated writes to ledger/audit/sync tables when RPCs are introduced. Mutation RPCs perform authorization, version compare, audit, idempotency, cursor and outbox work in one database transaction.
- Preserve append-only audit protections for application roles. The only exception is the private purge path after server time reaches the 30-day deadline; it deletes the transaction and audit rows atomically and cannot be invoked by the renderer.
- Keep the invoice bucket private. Validate owner path, attachment ID, transaction ownership, file type and size in both Storage policies and trusted application code.
- Keep Google tokens outside browser/Electron storage and logs. Expose only connection status, account label, resource status and retry state.
- This single-user app binds its one local profile to one Supabase owner. A different Auth identity cannot unlock or upload that profile. Do not add user switching or workspace behavior.

## 13. Migration dependency graph

No transaction import into the new cloud ledger is planned. The checked-in SQLite sample file has two transaction rows, but the owner confirmed they are sample data and need no migration; the file is not modified or used as a production source. Hosted Supabase was not accessed. Safe initialization and versioned migrations are still required.

```mermaid
flowchart TD
  SA02[SA-02 Schema and owner foundation] --> SA03[SA-03 Atomic server mutations and sync contract]
  SA03 --> SA04[SA-04 Electron offline store and bidirectional sync]
  SA03 --> SA05[SA-05 Canonical attachment pipeline]
  SA04 --> SA05
  SA02 --> SA06[SA-06 Per-user Google connection and resources]
  SA03 --> SA06
  SA05 --> SA07[SA-07 Sheets and Drive projection worker]
  SA06 --> SA07
  SA02 --> SA08[SA-08 Retention, operations and release readiness]
  SA03 --> SA08
  SA04 --> SA08
  SA05 --> SA08
  SA06 --> SA08
  SA07 --> SA08
```

### Safe initialization and future schema migration

1. New PostgreSQL owner setup creates settings and sync state idempotently after authentication. Starting an empty cloud ledger must not synthesize transactions.
2. Electron creates/opens its local profile without Auth. A local-only owner binding is assigned only after sign-in; the initial upload remains blocked until the user approves.
3. SQLite migrations are explicit and ordered. Back up before migration; verify migration ID/checksum, table/column checks and row counts. Never run startup `DROP TABLE` for recalculation or staging state.
4. The sample database inspection found `staged_transactions` (0 rows) and `recalculation_state` (1 row). The sample may be excluded from the new ledger by owner confirmation, but an application upgrade must not silently discard equivalent state from a real installation.
5. For a future real installation, preserve a byte-for-byte database/WAL backup first. If staged rows exist or `recalculation_state.pending` is true, migrate the pending historical edits as an unconfirmed draft or block the upgrade for explicit resolution. If no staged rows and no pending recalculation exist, retire the legacy tables only in a named, versioned migration after the backup and migration report succeed.
6. The present initializer’s unconditional `DROP TABLE` calls must be removed before any upgrade path is used. Database rollback is separate from application rollback; do not automatically run destructive downgrades.

## 14. Updated ADRs

| ADR | Decision | Rationale and trade-off |
|---|---|---|
| **ADR-01 — Single configured owner** | One configured Auth owner has one personal ledger; no additional users or shared workspaces. | Keeps the product single-user while preserving owner IDs/RLS as a security boundary. A second Auth identity exists only in negative authorization tests. |
| **ADR-02 — Canonical IDs** | UUIDs are the shared identifiers for new transactions, attachments, operations and server audit events. | Safe across offline devices. Empty starting state avoids a transaction-ID remap now; legacy mapping support remains needed for future upgrades. |
| **ADR-03 — Ordering** | PostgreSQL allocates stable per-owner ledger sequence values; preserve local ordering semantics for any future import. | Local provisional ordering can become server-assigned after sync. Balance calculation remains chronological and deterministic. |
| **ADR-04 — LWW semantics** | Last server-accepted mutation wins; server versions and arrival order decide. | Matches confirmation and avoids untrusted clocks. Delayed offline updates can overwrite newer values, so notify users and preserve replaced values in audit. |
| **ADR-05 — Idempotency/cursors** | Every operation has a stable ID and every owner has a monotonic server cursor. | Safe retries, restart recovery and incremental pulls. Operation receipt retention must exceed the supported offline/retry period. |
| **ADR-06 — Retention** | Server deletion time starts a 30-day recovery window; then transaction, attachment metadata and audit history are deleted together. | Requires a restricted purge function that can delete audit rows after deadline, a minimal expired-ID guard, and retryable deletion of external copies. |
| **ADR-07 — Attachment authority** | Supabase Storage is canonical; Drive is a per-user verified copy. | Offline files queue until upload; Drive failures do not affect financial writes. Requires durable retries and hash-based recovery. |
| **ADR-08 — Google connection lifecycle** | One account at a time. Disconnect pauses jobs and does not delete existing files. The same account reconnect resumes; a different account receives new resources. | Old jobs stay bound to the prior connection generation. Old files remain untouched if that account is not reconnected. |
| **ADR-09 — Empty operational cloud ledger** | No transaction history is imported into the new cloud ledger. The repository database is classified as sample data by the owner. | Do not use or delete the sample file during implementation. Keep upgrade tooling safe for future real data. |
| **ADR-10 — Offline startup and upload consent** | Local CRUD works before sign-in. Ask before the first upload; decline preserves data and retries the prompt later; approval enables automatic future sync. | Local data starts unbound and is bound to the one owner after sign-in. A different account cannot unlock it. |
| **ADR-11 — Time fields and status** | Preserve device creation time and add server acceptance time; show Pending/Synchronized/Failed and Retry. | Device clocks remain untrusted for conflict decisions and retention deadlines. |
| **ADR-12 — Background processing** | Keep PostgreSQL outbox as durable source of pending work; recommend Supabase Cron plus bounded Edge Function workers. | Lowest cross-service complexity, but Free Supabase inactivity pausing and limits prevent a production reliability promise. See §15. |

## 15. Background worker options and recommendation

Provider quotas and prices below were checked against official documentation on **2026-12-12**. They can change; recheck them before implementation. All providers still require application-level idempotency and a durable PostgreSQL outbox.

| Option | Free-tier and cost facts | Reliability and fit | Trade-offs |
|---|---|---|---|
| **Supabase Cron + Edge Function** | Supabase Cron uses `pg_cron`; docs show scheduling SQL or HTTP/Edge Function jobs, run history, and recommend at most 8 concurrent jobs and less than 10 minutes per job. Free Edge Functions include 500,000 invocations and have 256 MB memory, 2 seconds CPU and 150 seconds wall-clock limits. Free Supabase projects may pause after 7 days of low activity and have no automatic database backups. Pro is currently $25/month, does not pause for inactivity, and includes daily backups retained 7 days. Cron itself has no separate price line in the referenced docs; compute/DB/function quotas still apply. | **Recommended first implementation.** Same provider as canonical data; a server-side worker can lease rows from the durable outbox, call Sheets/Drive APIs, and retry. A missed cron run is recovered by the next poll. | A cron schedule is not a hard real-time SLA. Free project pausing means automatic work cannot be promised in production. Edge Function batch size must fit limits. Confirm Cron availability on the selected Supabase plan. |
| **Supabase Queues (`pgmq`) + Cron/Edge Function** | Queue messages use Postgres storage and the project’s DB/compute limits. Basic queues are logged/durable; unlogged queues may lose messages. Supabase documents visibility timeouts, archival and redelivery when a worker does not complete before visibility expires. | Good if the outbox grows or event-driven wakeups are useful. Keep the PostgreSQL outbox as truth; use queue messages as wakeups and recover by polling the outbox. | More moving parts than this single-user workload initially needs. Queue redelivery can repeat external side effects, so Google/Storage operations remain idempotent. Queue processing still needs a consumer schedule/worker. |
| **Vercel Cron + Vercel Queues** | Cron is included on all plans, but Hobby runs once/day with ±59-minute precision; Pro supports once/minute. Hobby is limited to personal, non-commercial use; Pro currently starts at $20/month. Queues is in beta: Hobby includes 1 million API operations/month; Pro is usage-based; operation prices are region-specific and start at $0.60 per million. Queue message TTL is 60 seconds to 7 days; delivery is at least once. Consumer Functions also use Vercel Function quotas. | Integrates with the website deployment and supports automatic redelivery. Queue consumers can be private Vercel Functions. It can be suitable when Vercel Pro and its beta queue are already acceptable. | A queue is not part of the PostgreSQL transaction. A DB outbox publisher/reconciler is still required. The 7-day TTL cannot itself schedule 30-day deletion. Beta/usage terms and a second platform increase operational coupling. |
| **External Cloudflare Worker with Cron Trigger** | Workers Free includes 100,000 requests/day and 10 ms CPU per Cron invocation. Workers Paid starts at $5/month and includes larger limits. Cron runs on UTC and configuration changes may take up to 15 minutes to propagate. | A small scheduled worker can call a protected Supabase RPC/Edge Function and process an outbox batch. Supabase remains the only source of truth. | Adds a Cloudflare account, deployment and secret management. Use PostgreSQL leases/idempotency because scheduled invocations can be interrupted; avoid making a separate Cloudflare database authoritative. |
| **GitHub Actions scheduled workflow** | Standard hosted runners are free for public repositories; private repositories use included minutes then paid usage according to plan. | Suitable for maintenance, reports or manual recovery tasks, not time-sensitive user synchronization. | GitHub documents that schedules can be delayed or dropped during high load; public-repository schedules can be disabled after 60 days without repository activity. No durable job lease/outbox semantics. Not recommended for financial deletion or user-visible sync. |

Sources: [Supabase Cron](https://supabase.com/docs/guides/cron), [Supabase Edge Function limits](https://supabase.com/docs/guides/functions/limits), [Supabase pricing](https://supabase.com/pricing), [Supabase Queues](https://supabase.com/docs/guides/queues/quickstart), [Vercel Cron pricing/limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing), [Vercel Queues and pricing](https://vercel.com/docs/queues/pricing), [Vercel Hobby terms](https://vercel.com/docs/plans/hobby), [Cloudflare Worker pricing and limits](https://developers.cloudflare.com/workers/platform/pricing/), [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [GitHub scheduled workflow behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).

### Recommended deployment profile

- Keep `integration_outbox` and `purge_jobs` in PostgreSQL as the durable source of truth. A wakeup queue is optional, never the only copy of pending work.
- Start with Supabase Cron invoking one private, bounded Supabase Edge Function dispatcher every minute for sync/projections, plus a daily purge-eligibility sweep. A per-minute poll is an initial design setting, not a user-confirmed freshness SLA.
- The function claims a small batch through a restricted RPC using leases/`SKIP LOCKED`; it does one external call per item, records success, and stops within the function limit. Expired leases return to retry.
- Use bounded exponential backoff with jitter for transient errors. Permanent failures stay visible as `Failed` with an operator-visible reason; do not delete the outbox entry. A later sweep republishes or retries work even if a wakeup was lost.
- Begin without `pgmq`; add it only if polling load or latency warrants it. This keeps the single-user system small and avoids two competing queue sources.
- Free plans are suitable for development/prototype use only if pauses, lack of automatic backups and quota exhaustion are acceptable. For unattended production ledger work, budget for Supabase Pro (currently $25/month). If the Vercel deployment is commercial, Hobby is not the appropriate plan under Vercel’s terms; its Pro plan currently starts at $20/month.

## 16. SA-02 through SA-08 implementation backlog

The order below includes expected files/modules as planning targets, not claims that they exist. SA-06 can proceed in parallel with SA-04/SA-05 after SA-02 owner and token-storage contracts are stable.

### SA-02 — Schema, local profile and safe initialization

- **Mission ID:** SA-02
- **Goals:** Establish empty cloud owner state, local-first startup, versioned SQLite migrations, record versions/cursors, consent, idempotency, purge metadata and owner isolation. Do not import the sample transaction rows.
- **Tasks and subtasks:**
  1. Define current PostgreSQL tables/constraints/indexes, `server_version`, `ledger_sequence`, owner cursor, device records and `expired_record_guards`.
  2. Add operation receipts, initial-upload consent receipts, durable integration/purge outboxes and Google resource metadata.
  3. Add a SQLite schema migration registry and single local profile with nullable owner binding, consent and sync status.
  4. Remove unversioned startup destruction; define a forward migration for `staged_transactions` and `recalculation_state` that preserves pending state or stops with an actionable migration error.
  5. Keep private data tables owner-scoped, including purge/outbox rows. Implement single-owner bootstrap without shared workspaces.
- **Dependencies:** Confirm initial account binding and retention of minimal expired-ID guards. No historical transaction import.
- **Expected files/modules:** `supabase/migrations/*`; `supabase/tests/*`; `lib/db.ts`; proposed `lib/db-migrations.ts`; `lib/ledger-repository.ts`; `types/ledger.ts`; proposed `types/sync.ts`; SQLite migration fixtures under `tests/fixtures`.
- **Acceptance criteria:** Empty Auth bootstrap is repeatable; no transactions are synthesized; Electron can create local data without sign-in; the first owner binding cannot change to another identity; the sample DB is untouched; staged/recalculation tables are not silently dropped by startup; migration version/checksum is recorded; anonymous and non-owner access is denied.
- **Automated tests:** SQLite fixture upgrades from current and legacy schemas without row loss; no destructive action on a temp DB until migration explicitly runs; PostgreSQL pgTAP for constraints/RLS/privileged purge gate; owner bootstrap and duplicate invocation tests.
- **Definition of Done:** Schema contract and compatibility notes reviewed; tests prove schema setup and safe migration on disposable data; no hosted schema is changed without a separate approved execution step.

### SA-03 — Atomic server mutations and sync API

- **Mission ID:** SA-03
- **Goals:** Make PostgreSQL mutation/version/audit/idempotency/cursor behavior atomic and define initial-upload consent and expired-operation responses.
- **Tasks and subtasks:**
  1. Implement authenticated create/update/delete/restore RPCs; derive owner from Auth.
  2. Lock per-record and per-owner state; allocate monotonic version, ledger sequence and change cursor.
  3. Implement operation receipts keyed by `(owner_id, operation_id)` and payload-hash mismatch rejection.
  4. Add push, pull, ack, initial-upload preflight/consent and full-resync contracts.
  5. Return `applied_over_newer` metadata; record before/after snapshots and a stable audit event for conflict notification.
  6. Return HTTP 410 `record_expired` for operations referencing purged IDs; never create a missing record through update/restore.
- **Dependencies:** SA-02.
- **Expected files/modules:** new PostgreSQL mutation/sync migrations; `app/api/sync/**/route.ts`; `lib/supabase-repository.ts`; proposed `lib/sync-service.ts`; audit types/repository; `tests/sync-api.test.ts`; database session tests.
- **Acceptance criteria:** Every accepted operation writes row, version, audit, receipt and cursor in one transaction; replay returns the same result without duplicate side effects; stale LWW overwrites notify and retain the replaced values; delete does not silently restore; expired IDs reject all mutation actions.
- **Automated tests:** Two independent PostgreSQL sessions race on one version; duplicate and mismatched operation IDs; rollback between writes; consent decline/approval; cursor ordering/pagination; owner mismatch and expired-operation 410.
- **Definition of Done:** RPC and API contracts documented; no public direct-write path can bypass the version/audit contract; concurrency test proves transaction-level locking.

### SA-04 — Electron offline CRUD, consent and synchronization

- **Mission ID:** SA-04
- **Goals:** Make SQLite the Electron working store in both online and offline operation while keeping the one owner’s data locked on sign-out.
- **Tasks and subtasks:**
  1. Route Electron CRUD to persistent SQLite and create local outbox/audit entries in the same SQLite transaction.
  2. Start and display the app without Auth; allow offline CRUD and preserve device creation timestamps.
  3. Add initial-upload preflight and consent UI. Decline keeps records local and prompts later; approval enables automatic sync.
  4. Add push/pull/ack worker loop with reconnect/startup resume, per-operation retry and full resync.
  5. Show Pending/Synchronized/Failed state and Retry. Display stale-overwrite notification with a history link.
  6. Sign-out locks local records and files without deleting them. Reject a different account from unlocking the bound profile.
- **Dependencies:** SA-03.
- **Expected files/modules:** `lib/db.ts`; `lib/ledger-repository.ts`; `components/providers/LedgerProvider.tsx`; new `lib/sync-client.ts`; sync API routes; Electron startup/auth bridge; provider/runtime tests; sync status UI components.
- **Acceptance criteria:** Offline create/edit/delete/restore survives process restart; no network call occurs before sign-in; first upload is impossible until approved; declining preserves data and re-prompts later; approval automatically syncs queued/new edits; sign-out leaves files intact but inaccessible until sign-in.
- **Automated tests:** Offline restart; initial consent accepted/declined; connectivity loss and recovery; sign-out lock; account mismatch; duplicate retry; conflict notification; statuses and manual retry; resync preserves unrelated pending operations.
- **Definition of Done:** End-to-end Electron tests cover offline startup, reconnect, restart and sign-out; local/cloud balances converge under approved version order.

### SA-05 — Canonical attachment pipeline

- **Mission ID:** SA-05
- **Goals:** Synchronize attachment originals to Supabase Storage as canonical, then schedule Drive copies without losing local offline files.
- **Tasks and subtasks:**
  1. Stage attachments locally with UUID and SHA-256; associate them with a transaction operation.
  2. Upload to private owner-scoped Storage using pending paths; verify MIME, size and hash before metadata commit.
  3. Make attachment metadata/audit/change-feed updates atomic after Storage verification.
  4. Add independent Storage and Drive statuses, retries, leases and stable idempotency identifiers.
  5. Implement attachment soft deletion/restoration and parent transaction delete/restore rules during the 30-day window.
- **Dependencies:** SA-03 and SA-04.
- **Expected files/modules:** `lib/attachments.ts`; `lib/supabase-repository.ts`; attachment API routes; Supabase Storage policy migration; `types/ledger.ts`; `tests/attachment-sync.test.ts`; local filesystem sync tests.
- **Acceptance criteria:** SHA-256-verified Supabase object is canonical; interrupted upload/mutation can retry without duplicate metadata or Drive file; private policy denies another owner; parent restore restores its still-active attachments; purge removes canonical object with a retryable manifest.
- **Automated tests:** Storage succeeds but DB write fails; DB commit response lost; MIME/size/path rejection; duplicate upload retry; local-only file survives restart; deletion/restore races; Drive timeout after remote create.
- **Definition of Done:** Attachment IDs, storage paths, hashes and audit links remain consistent across SQLite, PostgreSQL and Storage through injected failures.

### SA-06 — Single Google account lifecycle

- **Mission ID:** SA-06
- **Goals:** Move from per-device ZIP backup behavior to one server-managed Google connection with per-account workbook and attachment folder.
- **Tasks and subtasks:**
  1. Implement OAuth connect/callback/disconnect tied to the configured Supabase owner.
  2. Store refresh-token material in a server-only encrypted secret store; keep only references/status in application tables.
  3. Provision and persist workbook/folder IDs idempotently.
  4. Bind jobs to connection generation; pause on disconnect; retain existing files.
  5. Reconnect same Google subject and automatically resume jobs; a different subject receives new resources and cannot receive old jobs.
- **Dependencies:** SA-02; can proceed in parallel with SA-04/05 after owner and token-store interfaces are fixed.
- **Expected files/modules:** `app/api/google-drive/**`; `lib/google-drive-web.ts`; Electron OAuth bridge; new server OAuth/connection service; PostgreSQL connection/resource migrations and RLS; `tests/google-drive-connection.test.ts`.
- **Acceptance criteria:** Exactly one active account; no token is exposed to renderer or packaged app; disconnect leaves Google files untouched and pauses jobs; same account resumes; replacement account gets new resources; old resources and jobs remain isolated.
- **Automated tests:** OAuth state/PKCE; token encryption boundary; disconnect idempotency; same-account reconnect; different-account switch; job ownership/generation check.
- **Definition of Done:** No ZIP upload is used as the synchronization path; account changes cannot move or delete prior Google data.

### SA-07 — Durable background synchronization and Sheets/Drive projection

- **Mission ID:** SA-07
- **Goals:** Process durable server outbox jobs automatically and maintain one-way workbook/Drive mirrors.
- **Tasks and subtasks:**
  1. Implement a bounded worker that claims leases through private RPC and uses the selected Supabase Cron/Edge Function option.
  2. Add idempotent transaction row upsert keyed by transaction UUID, attachment mirror keyed by attachment UUID/hash, and per-destination retries.
  3. Implement automatic backoff, lease expiry, poison-job status, retry controls and operational monitoring.
  4. Ensure worker rescan finds outbox rows if a cron invocation or queue wakeup is lost.
  5. Separate projection failures from ledger sync status; Sheets/Drive never write back into ledger fields.
- **Dependencies:** SA-05 and SA-06; database outbox support from SA-02/03.
- **Expected files/modules:** `supabase/functions/*worker*`; private outbox-claim/complete RPCs; migration for integration outbox/indexes; scheduled-job configuration; workbook projection module; `tests/integration-worker.test.ts`.
- **Acceptance criteria:** Mutation and outbox enqueue are atomic; worker retries after crashes and deployments; duplicate messages do not duplicate rows/files; disconnected Google jobs pause; status and oldest-job age are observable; spreadsheet edits do not alter PostgreSQL.
- **Automated tests:** Function timeout after external success; duplicate delivery; lost wakeup then outbox sweep; provider rate limit/429; invalid refresh token; lease expiry; poison job; manual retry; Sheets/Drive idempotence.
- **Definition of Done:** Scheduler is configured in a disposable environment, all pending work survives restart and is automatically recovered, and spend/plan limits are documented.

### SA-08 — 30-day purge, recovery and production readiness

- **Mission ID:** SA-08
- **Goals:** Permanently delete eligible transactions, attachments and audit history while retrying cleanup across Storage, Google and Electron replicas.
- **Tasks and subtasks:**
  1. Implement private purge RPC with server-time validation, row locks, safe audit-trigger exception and atomic deletion of transaction/audit/attachment metadata.
  2. Write a minimal expired-ID guard and purge manifest before removing ledger rows; scrub payload-bearing operation receipts.
  3. Delete Supabase Storage objects, Sheet rows and Drive files idempotently; retain per-destination results and retry state.
  4. Pause Google cleanup while disconnected and resume only for the same connection generation.
  5. Deliver purge events/full-resync instructions to online devices; block offline restore after known deadline and prune local data on reconnect.
  6. Add dashboards/alerts for oldest pending job, expired retry count, failed deletes and paused disconnected jobs.
- **Dependencies:** SA-02 through SA-07; worker option selected; purge-ID guard retention policy accepted.
- **Expected files/modules:** retention and purge migrations; private purge/claim RPCs; retention Edge Function/job; `lib/sync-client.ts`; local purge handler; `tests/retention-purge.test.ts`; operational runbook.
- **Acceptance criteria:** Not restorable before 30 days; restores before deadline preserve IDs and cancel purge; at/after deadline server records and audit are atomically deleted; expired updates cannot recreate; partial Storage/Sheets/Drive failures retry; disconnected Google content remains untouched until same-account reconnect; local offline copies are pruned on reconnection.
- **Automated tests:** 29d 23h 59m; exact server deadline; deadline +1; restore racing purge; duplicate purge; crash after each external deletion; unavailable Storage; Drive 404/429; Google disconnect/reconnect/switch; offline device past deadline; stale create/update/replay rejected; audit trigger blocks direct delete but permits guarded purge only.
- **Definition of Done:** Recovery/purge behavior is demonstrated with fault injection on local/disposable infrastructure; no user ledger payload remains in purge manifests after completion; monitoring and recovery procedures are reviewed before production deployment.

## 17. Testing strategy

This design did not run tests. The following are implementation acceptance tests, not claims of current coverage.

### Database and concurrency

- PostgreSQL tests for constraints, integer paise, RLS, anonymous denial, wrong-owner denial, owner bootstrap, version increments, cursor ordering and immutable audit behavior.
- Two independent sessions update one transaction from the same base version. Confirm final content follows server acceptance order, each accepted mutation has its own version and audit before/after snapshot, and the later stale overwrite returns a notification outcome.
- Repeat the same operation ID after success and after a simulated lost HTTP response. Assert one ledger mutation, one change batch and stable response. Reuse ID with a changed payload and assert rejection.
- Exercise initial-upload consent: no push before approval, decline preserves local rows, re-prompt succeeds later, and approval survives app restart.

### SQLite and Electron

- Use temporary database copies/fixtures only. Upgrade the checked-in legacy schema shape and a schema with `staged_transactions` rows / pending recalculation; assert data is migrated or the upgrade blocks without deletion.
- Launch Electron without Auth and verify offline CRUD. Restart while pending, then reconnect and sync. Verify statuses Pending → Synchronized; inject a network/auth failure and verify Failed/retry behavior.
- Sign out and prove the profile is locked while rows/files remain. Sign in as a different test identity and prove it cannot unlock or upload the profile.
- Decline initial upload twice across separate sessions; prove no record or attachment is sent before approval.

### Attachments and Google

- Test upload/object creation followed by DB failure, DB success followed by lost response, repeated Drive create after timeout, corrupted hash, unsupported MIME and over-limit size.
- Verify one Drive object per attachment ID after repeated deliveries. Assert Sheets row updates are keyed by transaction UUID and manual Sheet edits never become ledger writes.
- Disconnect while jobs are pending; verify no further Google calls and no remote deletes. Reconnect same account and verify resume. Connect different account and prove old jobs/files are not retargeted.

### Retention and partial failure

- Use a controllable server clock in a disposable PostgreSQL test environment. Test before, exactly at and after `purge_after`.
- Race restore against purge and prove exactly one outcome commits. Direct clients cannot delete audit rows; guarded purge deletes transaction, attachment metadata and audit in one DB transaction.
- Fail each external step independently (Supabase Storage, Sheet row, Drive copy, local device), then retry. Verify idempotency, no missing job manifest and accurate status.
- Simulate an Electron device offline past 30 days. On reconnect, assert the server returns 410 for expired operations, the device cannot resurrect the row, unrelated outbox work remains, and full resync prunes expired local copies.

## 18. Remaining technical risks and unresolved decisions

Business decisions in §1 are settled. The following implementation choices still need technical confirmation:

1. **Production service plan:** Supabase Free can pause for inactivity and lacks automatic backups. Confirm whether the production minimum is Supabase Pro; Vercel Hobby is restricted to personal/non-commercial use.
2. **Worker freshness target:** the proposal uses a one-minute sync poll and daily purge scan. No service-level target for sync delay or purge delay was specified.
3. **Cron plan availability:** official Supabase Cron docs describe capability and execution guidance but do not state every plan’s availability in the reviewed page. Confirm in the actual project before committing to this scheduler.
4. **Expired-ID guard classification:** recommendation is to retain an opaque ID/version marker indefinitely because it contains no ledger values and prevents resurrection. Confirm its data-protection classification; if indefinite retention is not acceptable, an equivalent epoch/rebootstrap contract must reject every expired operation without the marker.
5. **Outbox/receipt cleanup:** payload-bearing receipts must be scrubbed at purge; define technical retention for non-purged operation receipts and completed job metadata without removing dedupe data while clients may retry.
6. **Offline local physical deletion:** a powered-off or disconnected Electron device cannot receive a server purge event. It may retain its local copy until reconnect; the app can block restoration based on the last known deadline but cannot guarantee remote deletion while offline.
7. **Audit purge trigger design:** current PostgreSQL audit protection blocks delete, and transaction FK currently restricts hard delete. The exact private-function authorization mechanism needs security review and PostgreSQL tests before migration.
8. **Initial-upload cloud mismatch:** if a future “empty” account already contains rows, the design blocks auto-merge. The product needs a support/reconciliation path; this does not authorize a historical import.
9. **At-rest encryption:** sign-out locks local files, but encryption of SQLite and invoice files on Windows is not yet specified.
10. **Google account replacement cleanup:** old account resources remain untouched and old jobs cannot be retargeted. If the user never reconnects the old identity, its remote files/jobs remain unresolved by design.

## 19. Architectural risks

- A long-delayed offline edit can win on server arrival and replace a newer cloud value; the UI notification and retained audit values are required safeguards, not prevention.
- Supabase Free is not an unattended production scheduler/database guarantee because project pause, no automatic backups and function quotas can interrupt work. Zero cost is suitable for development, not a reliable financial production promise.
- Physical deletion spans PostgreSQL, Storage, Drive, Sheets and offline SQLite. No distributed transaction can make these atomic; durable manifests, retries and visible incomplete status are mandatory.
- Audit history is deleted at day 30 by confirmed policy. That intentionally removes evidence of older edits after the recovery window; the minimum expired-ID guard is not an audit archive.
- A disconnected Google account may retain a remote copy beyond 30 days because deletion is paused until the same account reconnects. This follows the confirmed disconnect rule.
- The repository sample SQLite DB contains transaction rows and legacy staging tables even though it is not production data. The current initializer drops recalculation tables; that behavior must be fixed before upgrading any real local database.
- The current repository has Drive ZIP backup code but no Sheets projection or durable worker. SA-06/07 are replacements/additions, not configuration-only work.

## 20. Design completion note

This revision incorporates all confirmed business decisions, records the SQLite sample-database findings, compares worker options and defines the deletion, sync, consent and Google lifecycle contracts. It is a design and roadmap only. See §18 for unresolved technical decisions. No application code or database behavior was changed.
