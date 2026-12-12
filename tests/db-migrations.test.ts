import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import {
  applySqliteMigrations,
  SQLITE_DB_MIGRATIONS,
  sqliteMigrationChecksum,
  type SqliteMigration,
} from "@/lib/db-migrations";

describe("versioned SQLite initialization", () => {
  let tempDir: string;
  let dbPath: string;
  const originalDbPath = process.env.SUPPLIER_LEDGER_DB_PATH;

  beforeEach(() => {
    closeDb();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "supplier-ledger-migrations-"));
    dbPath = path.join(tempDir, "fixture.db");
    process.env.SUPPLIER_LEDGER_DB_PATH = dbPath;
  });

  afterEach(() => {
    closeDb();
    if (originalDbPath === undefined) {
      delete process.env.SUPPLIER_LEDGER_DB_PATH;
    } else {
      process.env.SUPPLIER_LEDGER_DB_PATH = originalDbPath;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("initializes a fresh database and atomically records its migration", () => {
    const db = getDb();
    const migration = db
      .prepare(`SELECT * FROM schema_migrations`)
      .get() as {
      migration_id: string;
      migration_name: string;
      checksum: string;
      applied_at: string;
    };

    expect(migration.migration_id).toBe("0001_core_schema");
    expect(migration.migration_name).toBe("Create the core local ledger schema");
    expect(migration.checksum).toBe(
      sqliteMigrationChecksum(SQLITE_DB_MIGRATIONS[0]!)
    );
    expect(migration.applied_at).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(tableNames(db)).toEqual(
      expect.arrayContaining([
        "schema_migrations",
        "transactions",
        "attachments",
        "audit_events",
        "app_settings",
      ])
    );
    expect(
      (db.prepare(`SELECT COUNT(*) AS n FROM app_settings`).get() as { n: number })
        .n
    ).toBe(1);
  });

  it("is repeatable and preserves user records after a simulated restart", () => {
    const firstDb = getDb();
    firstDb
      .prepare(
        `INSERT INTO transactions (
          id, sequence, tx_date, created_at, description, invoice_reference,
          billed_paise, paid_paise, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        "tx-fixture-1",
        4,
        "2026-12-01",
        "2026-12-01T10:00:00.000Z",
        "Fixture record",
        "INV-4",
        12000,
        0,
        null
      );
    const originalAppliedAt = (
      firstDb.prepare(`SELECT applied_at FROM schema_migrations`).get() as {
        applied_at: string;
      }
    ).applied_at;

    closeDb();
    const restartedDb = getDb();
    const rows = restartedDb
      .prepare(`SELECT * FROM transactions WHERE id = ?`)
      .all("tx-fixture-1") as { [key: string]: unknown }[];
    const migrationRows = restartedDb
      .prepare(`SELECT * FROM schema_migrations`)
      .all();

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "tx-fixture-1",
      sequence: 4,
      description: "Fixture record",
      invoice_reference: "INV-4",
      billed_paise: 12000,
    });
    expect(migrationRows).toHaveLength(1);
    expect(
      (migrationRows[0] as { applied_at: string }).applied_at
    ).toBe(originalAppliedAt);
  });

  it("upgrades a legacy core database in place without changing existing rows", () => {
    const fixture = new Database(dbPath);
    fixture.exec(LEGACY_TRANSACTIONS_SQL);
    fixture
      .prepare(
        `INSERT INTO transactions (
          id, sequence, tx_date, created_at, description, invoice_reference,
          billed_paise, paid_paise, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        "legacy-tx-9",
        9,
        "2025-07-14",
        "2025-07-14T09:15:00.000Z",
        "Existing record",
        "LEG-09",
        80000,
        12000,
        null
      );
    fixture.close();

    const migrated = getDb();
    const row = migrated
      .prepare(`SELECT * FROM transactions WHERE id = ?`)
      .get("legacy-tx-9") as Record<string, unknown>;

    expect(row).toMatchObject({
      id: "legacy-tx-9",
      sequence: 9,
      tx_date: "2025-07-14",
      description: "Existing record",
      invoice_reference: "LEG-09",
      billed_paise: 80000,
      paid_paise: 12000,
    });
    expect(tableNames(migrated)).toEqual(
      expect.arrayContaining([
        "schema_migrations",
        "transactions",
        "attachments",
        "audit_events",
        "app_settings",
      ])
    );
    expect(
      (migrated.prepare(`SELECT COUNT(*) AS n FROM transactions`).get() as { n: number })
        .n
    ).toBe(1);
  });

  it("preserves an existing staged row and stops with an actionable error", () => {
    const fixture = new Database(dbPath);
    fixture.exec(`${LEGACY_TRANSACTIONS_SQL}${LEGACY_STAGED_SQL}`);
    fixture
      .prepare(
        `INSERT INTO staged_transactions (
          id, sequence, tx_date, created_at, description, invoice_reference,
          billed_paise, paid_paise, deleted_at, last_verified_resulting_paise,
          inclusion_status, restored_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        "staged-1",
        11,
        "2025-08-20",
        "2025-08-20T10:00:00.000Z",
        "Pending historical edit",
        null,
        0,
        4500,
        null,
        4500,
        "included",
        null
      );
    fixture.close();

    expect(() => getDb()).toThrow(/staged_transactions contains 1 staged row/);

    const afterFailure = new Database(dbPath, { readonly: true });
    try {
      expect(
        afterFailure
          .prepare(`SELECT id, description, paid_paise FROM staged_transactions`)
          .all()
      ).toEqual([
        {
          id: "staged-1",
          description: "Pending historical edit",
          paid_paise: 4500,
        },
      ]);
      expect(tableExists(afterFailure, "schema_migrations")).toBe(false);
    } finally {
      afterFailure.close();
    }
  });

  it("preserves a legacy pending=false recalculation state", () => {
    const fixture = new Database(dbPath);
    fixture.exec(`${LEGACY_TRANSACTIONS_SQL}${LEGACY_RECALCULATION_SQL}`);
    fixture
      .prepare(
        `INSERT INTO recalculation_state (
          id, pending, pending_from_date, pending_edited_ids_json
        ) VALUES (?, ?, ?, ?)`
      )
      .run(1, 0, null, "[]");
    fixture.close();

    const migrated = getDb();
    expect(
      migrated.prepare(`SELECT * FROM recalculation_state`).all()
    ).toEqual([
      {
        id: 1,
        pending: 0,
        pending_from_date: null,
        pending_edited_ids_json: "[]",
      },
    ]);
    expect(tableExists(migrated, "recalculation_state")).toBe(true);
    expect(tableExists(migrated, "schema_migrations")).toBe(true);
  });

  it("blocks pending recalculation without changing its table or rows", () => {
    const fixture = new Database(dbPath);
    fixture.exec(`${LEGACY_TRANSACTIONS_SQL}${LEGACY_RECALCULATION_SQL}`);
    fixture
      .prepare(
        `INSERT INTO recalculation_state (
          id, pending, pending_from_date, pending_edited_ids_json
        ) VALUES (?, ?, ?, ?)`
      )
      .run(1, 1, "2025-08-01", '["tx-4"]');
    fixture.close();

    expect(() => getDb()).toThrow(/recalculation_state has pending value 1/);

    const afterFailure = new Database(dbPath, { readonly: true });
    try {
      expect(afterFailure.prepare(`SELECT * FROM recalculation_state`).all()).toEqual([
        {
          id: 1,
          pending: 1,
          pending_from_date: "2025-08-01",
          pending_edited_ids_json: '["tx-4"]',
        },
      ]);
      expect(tableExists(afterFailure, "schema_migrations")).toBe(false);
    } finally {
      afterFailure.close();
    }
  });

  it("rolls back failed migration SQL and its registry row", () => {
    const fixture = new Database(dbPath);
    const migrations: SqliteMigration[] = [
      {
        id: "0001_fixture_table",
        name: "Create fixture table",
        sql: "CREATE TABLE fixture_one (id INTEGER PRIMARY KEY);",
      },
      {
        id: "0002_forced_failure",
        name: "Fail after partial DDL",
        sql: `CREATE TABLE fixture_two (id INTEGER PRIMARY KEY);
              INSERT INTO missing_fixture_table VALUES (1);`,
      },
    ];

    expect(() => applySqliteMigrations(fixture, migrations)).toThrow(
      /0002_forced_failure.*rolled back/
    );
    expect(tableExists(fixture, "fixture_one")).toBe(true);
    expect(tableExists(fixture, "fixture_two")).toBe(false);
    expect(
      fixture.prepare(`SELECT migration_id FROM schema_migrations`).all()
    ).toEqual([{ migration_id: "0001_fixture_table" }]);
    fixture.close();
  });

  it("rejects an applied migration checksum mismatch without applying changes", () => {
    const fixture = new Database(dbPath);
    const migrations: SqliteMigration[] = [
      {
        id: "0001_checksum_fixture",
        name: "Checksum fixture",
        sql: "CREATE TABLE checksum_fixture (id INTEGER PRIMARY KEY);",
      },
    ];
    applySqliteMigrations(fixture, migrations);
    fixture
      .prepare(`UPDATE schema_migrations SET checksum = ? WHERE migration_id = ?`)
      .run("0".repeat(64), "0001_checksum_fixture");

    expect(() => applySqliteMigrations(fixture, migrations)).toThrow(
      /0001_checksum_fixture checksum mismatch/
    );
    expect(tableExists(fixture, "checksum_fixture")).toBe(true);
    expect(
      (
        fixture
          .prepare(`SELECT checksum FROM schema_migrations WHERE migration_id = ?`)
          .get("0001_checksum_fixture") as { checksum: string }
      ).checksum
    ).toBe("0".repeat(64));
    fixture.close();
  });
});

const LEGACY_TRANSACTIONS_SQL = `
  CREATE TABLE transactions (
    id TEXT PRIMARY KEY,
    sequence INTEGER NOT NULL UNIQUE,
    tx_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    invoice_reference TEXT,
    billed_paise INTEGER NOT NULL,
    paid_paise INTEGER NOT NULL,
    deleted_at TEXT
  );
`;

const LEGACY_STAGED_SQL = `
  CREATE TABLE staged_transactions (
    id TEXT PRIMARY KEY,
    sequence INTEGER NOT NULL UNIQUE,
    tx_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    invoice_reference TEXT,
    billed_paise INTEGER NOT NULL,
    paid_paise INTEGER NOT NULL,
    deleted_at TEXT,
    last_verified_resulting_paise INTEGER,
    inclusion_status TEXT NOT NULL DEFAULT 'included',
    restored_at TEXT
  );
`;

const LEGACY_RECALCULATION_SQL = `
  CREATE TABLE recalculation_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    pending INTEGER NOT NULL DEFAULT 0,
    pending_from_date TEXT,
    pending_edited_ids_json TEXT NOT NULL DEFAULT '[]'
  );
`;

function tableNames(db: Database.Database): string[] {
  return (
    db
      .prepare(
        `SELECT name FROM sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name`
      )
      .all() as { name: string }[]
  ).map((row) => row.name);
}

function tableExists(db: Database.Database, tableName: string): boolean {
  return Boolean(
    db
      .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(tableName)
  );
}
