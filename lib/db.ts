import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { DEFAULT_APP_SETTINGS } from "@/constants/ledger";

const globalForDb = globalThis as unknown as {
  __supplierLedgerDb?: Database.Database;
  __supplierLedgerDbPath?: string;
};

export function getDbPath(): string {
  return (
    process.env.SUPPLIER_LEDGER_DB_PATH?.trim() ||
    path.join(process.cwd(), "data", "supplier-ledger.db")
  );
}

export function getAttachmentsDir(): string {
  const dir = path.join(path.dirname(getDbPath()), "attachments");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function initializeSchema(db: Database.Database): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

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
      last_verified_resulting_paise INTEGER,
      inclusion_status TEXT NOT NULL DEFAULT 'included' CHECK (inclusion_status IN ('included', 'excluded_reference')),
      restored_at TEXT,
      CHECK (billed_paise > 0 OR paid_paise > 0)
    );

    CREATE TABLE IF NOT EXISTS staged_transactions (
      id TEXT PRIMARY KEY,
      sequence INTEGER NOT NULL UNIQUE,
      tx_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      invoice_reference TEXT,
      billed_paise INTEGER NOT NULL CHECK (billed_paise >= 0 AND billed_paise <= 10000000000),
      paid_paise INTEGER NOT NULL CHECK (paid_paise >= 0 AND paid_paise <= 10000000000),
      deleted_at TEXT,
      last_verified_resulting_paise INTEGER,
      inclusion_status TEXT NOT NULL DEFAULT 'included' CHECK (inclusion_status IN ('included', 'excluded_reference')),
      restored_at TEXT,
      CHECK (billed_paise > 0 OR paid_paise > 0)
    );

    CREATE TABLE IF NOT EXISTS recalculation_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0, 1)),
      pending_from_date TEXT,
      pending_edited_ids_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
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
  `);

  db.prepare(
    `INSERT OR IGNORE INTO recalculation_state (id, pending, pending_from_date, pending_edited_ids_json)
     VALUES (1, 0, NULL, '[]')`
  ).run();

  db.prepare(
    `INSERT OR IGNORE INTO app_settings (id, date_format, time_zone, currency, theme, supplier_json, business_json)
     VALUES (1, ?, ?, ?, ?, ?, ?)`
  ).run(
    DEFAULT_APP_SETTINGS.general.dateFormat,
    DEFAULT_APP_SETTINGS.general.timeZone,
    DEFAULT_APP_SETTINGS.general.currency,
    DEFAULT_APP_SETTINGS.appearance.theme,
    JSON.stringify(DEFAULT_APP_SETTINGS.supplier),
    JSON.stringify(DEFAULT_APP_SETTINGS.business)
  );
}

export function getDb(): Database.Database {
  const targetPath = getDbPath();

  if (
    globalForDb.__supplierLedgerDb &&
    globalForDb.__supplierLedgerDbPath === targetPath
  ) {
    return globalForDb.__supplierLedgerDb;
  }

  if (globalForDb.__supplierLedgerDb) {
    globalForDb.__supplierLedgerDb.close();
    globalForDb.__supplierLedgerDb = undefined;
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const db = new Database(targetPath);
  initializeSchema(db);

  globalForDb.__supplierLedgerDb = db;
  globalForDb.__supplierLedgerDbPath = targetPath;
  return db;
}

export function closeDb(): void {
  if (globalForDb.__supplierLedgerDb) {
    globalForDb.__supplierLedgerDb.close();
    globalForDb.__supplierLedgerDb = undefined;
    globalForDb.__supplierLedgerDbPath = undefined;
  }
}
