import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { recalculateLedger } from "@/lib/finance";
import {
  addTransactionRepo,
  getLedgerBootstrapState,
  restoreTransactionRepo,
  softDeleteTransactionRepo,
  updateSettingsRepo,
  updateTransactionRepo,
} from "@/lib/ledger-repository";

describe("SQLite ledger repository persistence", () => {
  let tempDir: string;
  let dbPath: string;
  const originalDbPath = process.env.SUPPLIER_LEDGER_DB_PATH;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "supplier-ledger-test-"));
    dbPath = path.join(tempDir, "test-ledger.db");
    process.env.SUPPLIER_LEDGER_DB_PATH = dbPath;
    closeDb();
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

  it("initializes a clean empty ledger and preserves records across DB close and reopen", () => {
    const initial = getLedgerBootstrapState();
    expect(initial.records).toEqual([]);
    expect(initial.auditEvents).toEqual([]);
    expect(initial.settings.supplier.name).toBe("Spider");
    expect(initial.settings.supplier.code).toBe("SUP-01");

    addTransactionRepo({
      date: "2026-12-01",
      description: "Advance payment",
      invoiceReference: "INV-100",
      paidPaise: 1_000_000, // ₹10,000
      billedPaise: 0,
    });
    addTransactionRepo({
      date: "2026-12-02",
      description: "",
      paidPaise: 0,
      billedPaise: 400_000, // ₹4,000
    });

    // Simulate full application restart
    closeDb();
    const reopened = getLedgerBootstrapState();
    expect(reopened.records).toHaveLength(2);
    expect(reopened.auditEvents).toHaveLength(2);

    const ledger = recalculateLedger(reopened.records);
    expect(ledger.summary.outstandingPayablePaise).toBe(600_000); // ₹6,000 Supplier Credit
    expect(ledger.summary.outstandingStatus).toBe("advance");
  });

  it("recalculates chronological balances immediately on edit and persists across restarts", () => {
    const s1 = addTransactionRepo({
      date: "2026-12-01",
      description: "First payment",
      paidPaise: 1_000_000,
      billedPaise: 0,
    });
    addTransactionRepo({
      date: "2026-12-05",
      description: "Later bill",
      paidPaise: 0,
      billedPaise: 300_000,
    });

    const firstId = s1.records[0]!.id;
    const upd = updateTransactionRepo(firstId, {
      date: "2026-12-01",
      description: "First payment",
      billedPaise: 0,
      paidPaise: 1_200_000,
    });
    expect(
      recalculateLedger(upd.state.records).summary.outstandingPayablePaise
    ).toBe(900_000);

    // Reopen DB and verify updated balance and audit trail persist
    closeDb();
    const reopened = getLedgerBootstrapState();
    expect(
      recalculateLedger(reopened.records).summary.outstandingPayablePaise
    ).toBe(900_000);
    expect(reopened.auditEvents[0]?.eventType).toBe("transaction_updated");
  });

  it("persists soft-delete, restore, settings, and enforces append-only audit triggers", () => {
    const s1 = addTransactionRepo({
      date: "2026-12-01",
      description: "Entry to delete",
      paidPaise: 500_000,
      billedPaise: 0,
    });
    const txId = s1.records[0]!.id;

    const afterDelete = softDeleteTransactionRepo(txId);
    expect(recalculateLedger(afterDelete.records).summary.transactionCount).toBe(0);

    const restored = restoreTransactionRepo(txId);
    expect(
      recalculateLedger(restored.state.records).summary.outstandingPayablePaise
    ).toBe(500_000);

    updateSettingsRepo({ dateFormat: "YYYY-MM-DD", theme: "dark" });
    closeDb();
    const afterSettings = getLedgerBootstrapState();
    expect(afterSettings.settings.general.dateFormat).toBe("YYYY-MM-DD");
    expect(afterSettings.settings.appearance.theme).toBe("dark");

    // Append-only triggers on audit_events
    const db = getDb();
    expect(() =>
      db.prepare(`UPDATE audit_events SET summary_note = 'tampered'`).run()
    ).toThrow(/append-only/);
    expect(() => db.prepare(`DELETE FROM audit_events`).run()).toThrow(
      /append-only/
    );
  });
});
