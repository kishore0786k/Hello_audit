import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  applySqliteMigrations,
  assertExistingCoreSchemaCompatible,
  assertLegacyRecalculationStateSafe,
} from "@/lib/db-migrations";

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
  db.pragma("busy_timeout = 5000");
  db.pragma("foreign_keys = ON");

  // Inspect legacy work before making any schema or journal-mode changes.
  assertLegacyRecalculationStateSafe(db);
  assertExistingCoreSchemaCompatible(db);

  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = FULL");
  applySqliteMigrations(db);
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
  try {
    initializeSchema(db);
  } catch (error) {
    db.close();
    throw error;
  }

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
