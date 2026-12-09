import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { recalculateLedger } from "@/lib/finance";
import {
  addTransactionRepo,
  confirmRecalculationRepo,
  discardPendingChangesRepo,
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
    expect(initial.verifiedRecords).toEqual([]);
    expect(initial.auditEvents).toEqual([]);
    expect(initial.recalculationPending).toBe(false);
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
    expect(reopened.verifiedRecords).toHaveLength(2);
    expect(reopened.auditEvents).toHaveLength(2);

    const ledger = recalculateLedger(reopened.verifiedRecords);
    expect(ledger.summary.outstandingPayablePaise).toBe(600_000); // ₹6,000 Supplier Credit
    expect(ledger.summary.outstandingStatus).toBe("advance");
  });

  it("persists staged recalculation across restarts and supports confirm & discard", () => {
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

    const firstId = s1.verifiedRecords[0]!.id;
    const upd = updateTransactionRepo(firstId, {
      date: "2026-12-01",
      description: "First payment",
      billedPaise: 0,
      paidPaise: 1_200_000,
      requiresRecalculation: true,
    });
    expect(upd.outcome).toBe("pending");

    // Reopen DB while recalculation is pending
    closeDb();
    const whilePending = getLedgerBootstrapState();
    expect(whilePending.recalculationPending).toBe(true);
    expect(
      recalculateLedger(whilePending.verifiedRecords).summary
        .outstandingPayablePaise
    ).toBe(700_000);
    expect(
      recalculateLedger(whilePending.stagedRecords).summary
        .outstandingPayablePaise
    ).toBe(900_000);

    // Confirm recalculation
    const confirmed = confirmRecalculationRepo();
    expect(confirmed.recalculationPending).toBe(false);
    expect(
      recalculateLedger(confirmed.verifiedRecords).summary
        .outstandingPayablePaise
    ).toBe(900_000);
    expect(confirmed.auditEvents[0]?.eventType).toBe(
      "balance_recalculation_completed"
    );

    // Stage another edit and discard it
    updateTransactionRepo(firstId, {
      date: "2026-12-01",
      description: "First payment",
      billedPaise: 0,
      paidPaise: 1_500_000,
      requiresRecalculation: true,
    });
    const discarded = discardPendingChangesRepo();
    expect(discarded.recalculationPending).toBe(false);
    expect(
      recalculateLedger(discarded.verifiedRecords).summary
        .outstandingPayablePaise
    ).toBe(900_000);
  });

  it("persists soft-delete, two-mode restore, settings, and enforces append-only audit triggers", () => {
    const s1 = addTransactionRepo({
      date: "2026-12-01",
      description: "Entry to delete",
      paidPaise: 500_000,
      billedPaise: 0,
    });
    const txId = s1.verifiedRecords[0]!.id;

    const afterDelete = softDeleteTransactionRepo(txId, 500_000);
    expect(recalculateLedger(afterDelete.verifiedRecords).summary.transactionCount).toBe(0);

    const restored = restoreTransactionRepo(txId, "reference_only");
    expect(restored.outcome).toBe("reference_only");
    expect(
      recalculateLedger(restored.state.verifiedRecords).summary
        .outstandingPayablePaise
    ).toBe(0);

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
