import { createHash } from "node:crypto";
import Database from "better-sqlite3";
import { DEFAULT_APP_SETTINGS } from "@/constants/ledger";

export interface SqliteMigration {
  id: string;
  name: string;
  sql: string;
}

interface AppliedMigrationRow {
  migration_id: string;
  migration_name: string;
  checksum: string;
  applied_at: string;
}

const CORE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    sequence INTEGER NOT NULL UNIQUE,
    tx_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    invoice_reference TEXT,
    billed_paise INTEGER NOT NULL CHECK (billed_paise >= 0 AND billed_paise <= 10000000000),
    paid_paise INTEGER NOT NULL CHECK (paid_paise >= 0 AND paid_paise <= 10000000000),
    deleted_at TEXT,
    CHECK (billed_paise > 0 OR paid_paise > 0)
  );

  CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    transaction_id TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
    storage_path TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_events (
    id TEXT PRIMARY KEY,
    sequence INTEGER NOT NULL UNIQUE,
    transaction_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    transaction_description TEXT NOT NULL DEFAULT '',
    invoice_reference TEXT,
    attachment_id TEXT,
    attachment_filename TEXT,
    changes_json TEXT NOT NULL DEFAULT '[]',
    summary_note TEXT
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    date_format TEXT NOT NULL DEFAULT 'DD MMM YYYY',
    time_zone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    currency TEXT NOT NULL DEFAULT 'INR',
    theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
    supplier_json TEXT NOT NULL,
    business_json TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_transactions_chronological
    ON transactions (tx_date ASC, created_at ASC, sequence ASC);
  CREATE INDEX IF NOT EXISTS idx_attachments_tx_id
    ON attachments (transaction_id);
  CREATE INDEX IF NOT EXISTS idx_audit_events_seq
    ON audit_events (sequence DESC);

  CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_update
  BEFORE UPDATE ON audit_events
  BEGIN
    SELECT RAISE(ABORT, 'audit_events is append-only; UPDATE is prohibited.');
  END;

  CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_delete
  BEFORE DELETE ON audit_events
  BEGIN
    SELECT RAISE(ABORT, 'audit_events is append-only; DELETE is prohibited.');
  END;

  INSERT OR IGNORE INTO app_settings (
    id, date_format, time_zone, currency, theme, supplier_json, business_json
  ) VALUES (
    1,
    ${sqlLiteral(DEFAULT_APP_SETTINGS.general.dateFormat)},
    ${sqlLiteral(DEFAULT_APP_SETTINGS.general.timeZone)},
    ${sqlLiteral(DEFAULT_APP_SETTINGS.general.currency)},
    ${sqlLiteral(DEFAULT_APP_SETTINGS.appearance.theme)},
    ${sqlLiteral(JSON.stringify(DEFAULT_APP_SETTINGS.supplier))},
    ${sqlLiteral(JSON.stringify(DEFAULT_APP_SETTINGS.business))}
  );
`;

export const SQLITE_DB_MIGRATIONS: readonly SqliteMigration[] = [
  {
    id: "0001_core_schema",
    name: "Create the core local ledger schema",
    sql: CORE_SCHEMA_SQL,
  },
];

export function sqliteMigrationChecksum(migration: SqliteMigration): string {
  return createHash("sha256").update(migration.sql, "utf8").digest("hex");
}

/**
 * Applies each migration under its own IMMEDIATE transaction. The migration
 * SQL and its registry row commit or roll back together.
 */
export function applySqliteMigrations(
  db: Database.Database,
  migrations: readonly SqliteMigration[] = SQLITE_DB_MIGRATIONS
): void {
  const orderedMigrations = [...migrations].sort((left, right) =>
    left.id.localeCompare(right.id)
  );
  validateMigrationList(orderedMigrations);
  ensureMigrationRegistry(db);

  const appliedRows = db
    .prepare(
      `SELECT migration_id, migration_name, checksum, applied_at
       FROM schema_migrations
       ORDER BY migration_id ASC`
    )
    .all() as AppliedMigrationRow[];
  const appliedById = new Map(
    appliedRows.map((row) => [row.migration_id, row])
  );
  const knownIds = new Set(orderedMigrations.map((migration) => migration.id));

  for (const row of appliedRows) {
    if (!knownIds.has(row.migration_id)) {
      throw new Error(
        `SQLite migration ${row.migration_id} is recorded but is not present in this application build. Restore the matching application version or add a forward migration; the database was not changed.`
      );
    }
  }

  for (const migration of orderedMigrations) {
    const checksum = sqliteMigrationChecksum(migration);
    const applied = appliedById.get(migration.id);

    if (applied) {
      if (applied.migration_name !== migration.name) {
        throw new Error(
          `SQLite migration ${migration.id} has a name mismatch. Restore the migration definition that created this database; the database was not changed.`
        );
      }
      if (applied.checksum !== checksum) {
        throw new Error(
          `SQLite migration ${migration.id} checksum mismatch. Restore the original migration SQL or add a new forward migration; the database was not changed.`
        );
      }
      continue;
    }

    const applyAndRecord = db.transaction(() => {
      // Another process may have completed this migration while this process
      // waited for the write lock. Recheck after acquiring the lock.
      const concurrentlyApplied = db
        .prepare(
          `SELECT migration_name, checksum
           FROM schema_migrations WHERE migration_id = ?`
        )
        .get(migration.id) as
        | { migration_name: string; checksum: string }
        | undefined;
      if (concurrentlyApplied) {
        if (concurrentlyApplied.migration_name !== migration.name) {
          throw new Error(
            `SQLite migration ${migration.id} has a name mismatch after acquiring the migration lock.`
          );
        }
        if (concurrentlyApplied.checksum !== checksum) {
          throw new Error(
            `SQLite migration ${migration.id} checksum mismatch after acquiring the migration lock.`
          );
        }
        return;
      }

      db.exec(migration.sql);
      db.prepare(
        `INSERT INTO schema_migrations (
          migration_id, migration_name, checksum, applied_at
        ) VALUES (?, ?, ?, ?)`
      ).run(migration.id, migration.name, checksum, new Date().toISOString());
    });

    try {
      applyAndRecord.immediate();
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `SQLite migration ${migration.id} (${migration.name}) failed and was rolled back. No part of this migration was committed. Cause: ${detail}`,
        { cause: error }
      );
    }
  }
}

/**
 * Legacy recalculation tables are intentionally retained. Pending/unknown
 * state is blocked until a dedicated, reviewed migration can interpret it.
 */
export function assertLegacyRecalculationStateSafe(
  db: Database.Database
): void {
  const issues: string[] = [];

  if (tableExists(db, "staged_transactions")) {
    const row = db
      .prepare(`SELECT COUNT(*) AS row_count FROM staged_transactions`)
      .get() as { row_count: number };
    if (row.row_count > 0) {
      issues.push(
        `staged_transactions contains ${row.row_count} staged row(s)`
      );
    }
  }

  if (tableExists(db, "recalculation_state")) {
    const columns = db
      .prepare(`PRAGMA table_info(recalculation_state)`)
      .all() as { name: string }[];
    if (!columns.some((column) => column.name === "pending")) {
      issues.push(
        "recalculation_state does not have the expected pending column"
      );
    } else {
      const states = db
        .prepare(`SELECT pending FROM recalculation_state`)
        .all() as { pending: unknown }[];
      if (states.length > 1) {
        issues.push(
          `recalculation_state contains ${states.length} rows and cannot be classified safely`
        );
      } else if (states.length === 1 && states[0]?.pending !== 0) {
        issues.push(
          `recalculation_state has pending value ${String(states[0]?.pending)}`
        );
      }
    }
  }

  if (issues.length > 0) {
    throw new Error(
      `SQLite initialization stopped because legacy recalculation data needs review: ${issues.join("; ")}. No schema migration was applied and the legacy tables were left unchanged. Open this database with the compatible prior application version to finish or cancel recalculation, or make a backup and contact Supplier Ledger support before retrying.`
    );
  }
}

/** Existing tables are never rebuilt; incompatible shapes fail before migration. */
export function assertExistingCoreSchemaCompatible(
  db: Database.Database
): void {
  const requiredColumns: Record<string, readonly string[]> = {
    transactions: [
      "id",
      "sequence",
      "tx_date",
      "created_at",
      "description",
      "invoice_reference",
      "billed_paise",
      "paid_paise",
      "deleted_at",
    ],
    attachments: [
      "id",
      "transaction_id",
      "filename",
      "mime_type",
      "size_bytes",
      "storage_path",
      "created_at",
    ],
    audit_events: [
      "id",
      "sequence",
      "transaction_id",
      "event_type",
      "timestamp",
      "transaction_description",
      "invoice_reference",
      "attachment_id",
      "attachment_filename",
      "changes_json",
      "summary_note",
    ],
    app_settings: [
      "id",
      "date_format",
      "time_zone",
      "currency",
      "theme",
      "supplier_json",
      "business_json",
    ],
  };
  const problems: string[] = [];

  for (const [tableName, expectedColumns] of Object.entries(requiredColumns)) {
    if (!tableExists(db, tableName)) continue;
    const actualColumns = new Set(
      (
        db.prepare(`PRAGMA table_info(${tableName})`).all() as {
          name: string;
        }[]
      ).map((column) => column.name)
    );
    const missing = expectedColumns.filter((column) => !actualColumns.has(column));
    if (missing.length > 0) {
      problems.push(`${tableName} is missing ${missing.join(", ")}`);
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `SQLite initialization stopped because an existing table has an unsupported schema: ${problems.join("; ")}. No schema migration was applied. Preserve a database copy and use a version-specific migration before reopening this file.`
    );
  }
}

function validateMigrationList(migrations: readonly SqliteMigration[]): void {
  const seenIds = new Set<string>();
  let previousId: string | undefined;

  for (const migration of migrations) {
    if (!/^\d{4,}_[a-z0-9_]+$/.test(migration.id)) {
      throw new Error(`Invalid SQLite migration ID: ${migration.id}`);
    }
    if (seenIds.has(migration.id)) {
      throw new Error(`Duplicate SQLite migration ID: ${migration.id}`);
    }
    if (!migration.name.trim() || !migration.sql.trim()) {
      throw new Error(`SQLite migration ${migration.id} is incomplete.`);
    }
    if (previousId !== undefined && migration.id <= previousId) {
      throw new Error("SQLite migrations are not in deterministic ID order.");
    }
    seenIds.add(migration.id);
    previousId = migration.id;
  }
}

function ensureMigrationRegistry(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_id TEXT PRIMARY KEY,
      migration_name TEXT NOT NULL,
      checksum TEXT NOT NULL CHECK (length(checksum) = 64),
      applied_at TEXT NOT NULL
    );
  `);

  const expectedColumns = [
    "migration_id",
    "migration_name",
    "checksum",
    "applied_at",
  ];
  const actualColumns = new Set(
    (db.prepare(`PRAGMA table_info(schema_migrations)`).all() as { name: string }[])
      .map((column) => column.name)
  );
  const missing = expectedColumns.filter((column) => !actualColumns.has(column));
  if (missing.length > 0) {
    throw new Error(
      `SQLite migration registry is incompatible (missing ${missing.join(", ")}). The database was not migrated.`
    );
  }
}

function tableExists(db: Database.Database, tableName: string): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`
      )
      .get(tableName)
  );
}

function sqlLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}
