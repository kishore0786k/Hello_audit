import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createLocalBackup,
  exportBackupAsZipBuffer,
  getBackupsDir,
  listLocalBackups,
  restoreLocalBackup,
  restoreLocalBackupFromZipBuffer,
  validateBackupDirectory,
} from "@/lib/backup";
import { closeDb, getAttachmentsDir } from "@/lib/db";
import { recalculateLedger } from "@/lib/finance";
import {
  addTransactionRepo,
  getAttachmentRecordById,
  getLedgerBootstrapState,
  saveUploadedAttachmentRecord,
  updateSettingsRepo,
  updateTransactionRepo,
} from "@/lib/ledger-repository";

describe("Local SQLite backup and restore", () => {
  let tempRoot: string;
  let sourceDbPath: string;
  let cleanTargetDbPath: string;
  const originalDbPath = process.env.SUPPLIER_LEDGER_DB_PATH;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "supplier-ledger-bak-"));
    sourceDbPath = path.join(tempRoot, "source", "ledger.db");
    cleanTargetDbPath = path.join(tempRoot, "target", "ledger.db");
    process.env.SUPPLIER_LEDGER_DB_PATH = sourceDbPath;
    closeDb();
  });

  afterEach(() => {
    closeDb();
    if (originalDbPath === undefined) {
      delete process.env.SUPPLIER_LEDGER_DB_PATH;
    } else {
      process.env.SUPPLIER_LEDGER_DB_PATH = originalDbPath;
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it("creates a WAL-safe backup with attachments, settings, and staged state, and restores into a clean DB", async () => {
    // 1. Populate source DB with transactions, attachment binary, settings, and pending recalculation
    const attId = "att-test-invoice-1";
    const attDir = getAttachmentsDir();
    const attFilePath = path.join(attDir, `${attId}.png`);
    const attBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    fs.writeFileSync(attFilePath, attBytes);

    const pendingAttachment = {
      id: attId,
      transactionId: "pending",
      filename: "invoice-001.png",
      mimeType: "image/png" as const,
      sizeBytes: attBytes.byteLength,
      previewUrl: `/api/attachments/${attId}`,
      createdAt: "2026-12-01T10:00:00.000Z",
    };
    saveUploadedAttachmentRecord(pendingAttachment, attFilePath);

    const afterFirst = addTransactionRepo({
      date: "2026-12-01",
      description: "Advance payment",
      invoiceReference: "INV-101",
      paidPaise: 1_000_000,
      billedPaise: 0,
      attachments: [pendingAttachment],
    });
    addTransactionRepo({
      date: "2026-12-05",
      description: "Hardware bill",
      paidPaise: 0,
      billedPaise: 300_000,
    });

    updateSettingsRepo({
      dateFormat: "YYYY-MM-DD",
      theme: "dark",
    });

    // Stage a historical edit so recalculationPending = true is also backed up
    const firstTxId = afterFirst.verifiedRecords[0]!.id;
    updateTransactionRepo(firstTxId, {
      date: "2026-12-01",
      description: "Advance payment",
      invoiceReference: "INV-101",
      paidPaise: 1_200_000,
      billedPaise: 0,
      attachments: [pendingAttachment],
      requiresRecalculation: true,
    });

    // 2. Create backup and validate it
    const backup = await createLocalBackup();
    expect(backup.transactionCount).toBe(2);
    expect(backup.attachmentCount).toBe(1);
    expect(backup.auditEventCount).toBeGreaterThanOrEqual(4);

    const sourceBackupsDir = getBackupsDir();
    const manifest = validateBackupDirectory(
      path.join(sourceBackupsDir, backup.backupId)
    );
    expect(manifest.backupId).toBe(backup.backupId);

    // 3. Copy backup into a clean target environment and restore into a clean DB
    closeDb();
    process.env.SUPPLIER_LEDGER_DB_PATH = cleanTargetDbPath;
    const targetBackupsDir = getBackupsDir();
    fs.cpSync(
      path.join(sourceBackupsDir, backup.backupId),
      path.join(targetBackupsDir, backup.backupId),
      { recursive: true }
    );

    // Confirm target DB starts empty before restore
    expect(getLedgerBootstrapState().verifiedRecords).toHaveLength(0);

    const restoreResult = await restoreLocalBackup(backup.backupId);
    expect(restoreResult.restoredBackupId).toBe(backup.backupId);
    expect(fs.existsSync(path.join(restoreResult.recoveryBackupPath, "ledger.db"))).toBe(true);

    // 4. Verify all restored transactions, balances, staged state, audit history, settings, and attachments
    const restored = getLedgerBootstrapState();
    expect(restored.verifiedRecords).toHaveLength(2);
    expect(recalculateLedger(restored.verifiedRecords).summary.outstandingPayablePaise).toBe(700_000);
    expect(restored.recalculationPending).toBe(true);
    expect(recalculateLedger(restored.stagedRecords).summary.outstandingPayablePaise).toBe(900_000);
    expect(restored.settings.general.dateFormat).toBe("YYYY-MM-DD");
    expect(restored.settings.appearance.theme).toBe("dark");
    expect(restored.auditEvents.length).toBeGreaterThanOrEqual(4);

    const restoredAtt = getAttachmentRecordById(attId);
    expect(restoredAtt).toBeDefined();
    expect(restoredAtt!.storage_path.startsWith(path.resolve(getAttachmentsDir()))).toBe(true);
    expect(fs.readFileSync(restoredAtt!.storage_path)).toEqual(attBytes);
  });

  it("rejects invalid, corrupted, or incomplete backups without modifying live database", async () => {
    addTransactionRepo({
      date: "2026-12-01",
      description: "Live entry must survive",
      paidPaise: 500_000,
      billedPaise: 0,
    });
    const backup = await createLocalBackup();
    const backupDir = path.join(getBackupsDir(), backup.backupId);

    // 1. Corrupt ledger.db -> checksum mismatch
    const corruptedDir = path.join(getBackupsDir(), "backup-corrupt-1");
    fs.cpSync(backupDir, corruptedDir, { recursive: true });
    fs.appendFileSync(path.join(corruptedDir, "ledger.db"), "corrupt-bytes");
    await expect(restoreLocalBackup("backup-corrupt-1")).rejects.toThrow(
      /checksum mismatch/i
    );

    // 2. Missing manifest.json
    const missingManifestDir = path.join(getBackupsDir(), "backup-nomanifest-1");
    fs.cpSync(backupDir, missingManifestDir, { recursive: true });
    fs.rmSync(path.join(missingManifestDir, "manifest.json"));
    expect(listLocalBackups().some((b) => b.backupId === "backup-nomanifest-1")).toBe(false);
    await expect(restoreLocalBackup("backup-nomanifest-1")).rejects.toThrow(
      /missing manifest\.json/i
    );

    // 3. Path traversal backupId rejected
    await expect(restoreLocalBackup("../outside")).rejects.toThrow(
      /invalid backup identifier/i
    );

    // Live DB remains untouched
    const live = getLedgerBootstrapState();
    expect(live.verifiedRecords).toHaveLength(1);
    expect(live.verifiedRecords[0]?.description).toBe("Live entry must survive");
  });

  it("rolls back to pre-restore recovery copy if an incomplete attachment fails mid-restore", async () => {
    // Populate live DB with existing transaction
    addTransactionRepo({
      date: "2026-12-01",
      description: "Original live entry",
      paidPaise: 250_000,
      billedPaise: 0,
    });

    // Create a backup with an attachment, then remove the attachment file from the backup
    const attId = "att-missing-on-restore";
    const attPath = path.join(getAttachmentsDir(), `${attId}.jpg`);
    fs.writeFileSync(attPath, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
    saveUploadedAttachmentRecord(
      {
        id: attId,
        transactionId: "pending",
        filename: "missing.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 4,
        previewUrl: `/api/attachments/${attId}`,
        createdAt: "2026-12-01T10:00:00.000Z",
      },
      attPath
    );

    const backup = await createLocalBackup();
    const backupDir = path.join(getBackupsDir(), backup.backupId);
    fs.rmSync(path.join(backupDir, "attachments", `${attId}.jpg`));

    await expect(restoreLocalBackup(backup.backupId)).rejects.toThrow(
      /missing attachment/i
    );

    // Verify original live state is intact
    const live = getLedgerBootstrapState();
    expect(live.verifiedRecords).toHaveLength(1);
    expect(live.verifiedRecords[0]?.description).toBe("Original live entry");
  });

  it("exports a backup as ZIP and restores it into a clean DB, rejecting corrupted ZIPs", async () => {
    const attId = "att-zip-1";
    const attPath = path.join(getAttachmentsDir(), `${attId}.png`);
    const attBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    fs.writeFileSync(attPath, attBytes);

    const attachment = {
      id: attId,
      transactionId: "pending",
      filename: "zip-invoice.png",
      mimeType: "image/png" as const,
      sizeBytes: attBytes.byteLength,
      previewUrl: `/api/attachments/${attId}`,
      createdAt: "2026-12-01T10:00:00.000Z",
    };
    saveUploadedAttachmentRecord(attachment, attPath);

    addTransactionRepo({
      date: "2026-12-01",
      description: "ZIP payment",
      paidPaise: 800_000,
      billedPaise: 0,
      attachments: [attachment],
    });

    const exported = await exportBackupAsZipBuffer();
    expect(exported.filename).toMatch(/^supplier-ledger-backup-.*\.zip$/);
    expect(exported.buffer.byteLength).toBeGreaterThan(0);

    // Switch to clean target DB and restore from ZIP
    closeDb();
    process.env.SUPPLIER_LEDGER_DB_PATH = cleanTargetDbPath;
    expect(getLedgerBootstrapState().verifiedRecords).toHaveLength(0);

    const restored = await restoreLocalBackupFromZipBuffer(exported.buffer);
    expect(restored.restoredBackupId).toBe(exported.backupId);

    const targetState = getLedgerBootstrapState();
    expect(targetState.verifiedRecords).toHaveLength(1);
    expect(targetState.verifiedRecords[0]?.description).toBe("ZIP payment");
    expect(
      recalculateLedger(targetState.verifiedRecords).summary
        .outstandingPayablePaise
    ).toBe(800_000);
    const restoredAtt = getAttachmentRecordById(attId);
    expect(fs.readFileSync(restoredAtt!.storage_path)).toEqual(attBytes);

    // Reject corrupted ZIP without losing restored state
    await expect(
      restoreLocalBackupFromZipBuffer(Buffer.from("not-a-zip"))
    ).rejects.toThrow(/invalid or corrupted zip/i);
    expect(getLedgerBootstrapState().verifiedRecords).toHaveLength(1);
  });
});
