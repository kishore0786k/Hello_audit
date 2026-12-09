import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";
import Database from "better-sqlite3";
import { closeDb, getAttachmentsDir, getDb, getDbPath } from "@/lib/db";
import { getLedgerBootstrapState } from "@/lib/ledger-repository";

export interface BackupAttachmentManifestItem {
  id: string;
  filename: string;
  relativePath: string;
  sha256: string;
  sizeBytes: number;
}

export interface BackupManifest {
  version: 1;
  backupId: string;
  createdAt: string;
  dbSha256: string;
  dbSizeBytes: number;
  transactionCount: number;
  auditEventCount: number;
  attachmentCount: number;
  attachments: BackupAttachmentManifestItem[];
}

export interface BackupSummaryItem {
  backupId: string;
  createdAt: string;
  dbSizeBytes: number;
  transactionCount: number;
  auditEventCount: number;
  attachmentCount: number;
}

const REQUIRED_TABLES = [
  "transactions",
  "staged_transactions",
  "recalculation_state",
  "attachments",
  "audit_events",
  "app_settings",
] as const;

export function getBackupsDir(): string {
  const dir = path.join(path.dirname(getDbPath()), "backups");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function makeTimestampSlug(date: Date): string {
  return date
    .toISOString()
    .replace(/[:.]/g, "-")
    .replace("T", "_")
    .slice(0, 19);
}

function removeWalSidecars(dbPath: string): void {
  for (const suffix of ["-wal", "-shm"]) {
    const sidecar = `${dbPath}${suffix}`;
    if (fs.existsSync(sidecar)) {
      fs.rmSync(sidecar, { force: true });
    }
  }
}

function copyDirRecursive(srcDir: string, destDir: string): void {
  fs.mkdirSync(destDir, { recursive: true });
  if (!fs.existsSync(srcDir)) return;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function resolveSafeBackupDir(backupId: string): string {
  if (!/^backup-[a-zA-Z0-9_-]+$/.test(backupId)) {
    throw new Error("Invalid backup identifier.");
  }
  const backupsRoot = path.resolve(getBackupsDir());
  const targetDir = path.resolve(path.join(backupsRoot, backupId));
  if (!targetDir.startsWith(backupsRoot + path.sep)) {
    throw new Error("Invalid backup path.");
  }
  if (!fs.existsSync(targetDir)) {
    throw new Error("Selected backup does not exist.");
  }
  return targetDir;
}

export function listLocalBackups(): BackupSummaryItem[] {
  const backupsRoot = getBackupsDir();
  const entries = fs.readdirSync(backupsRoot, { withFileTypes: true });
  const items: BackupSummaryItem[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("backup-")) {
      continue;
    }
    const manifestPath = path.join(backupsRoot, entry.name, "manifest.json");
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const parsed = JSON.parse(
        fs.readFileSync(manifestPath, "utf8")
      ) as BackupManifest;
      if (parsed.version !== 1 || !parsed.backupId) continue;
      items.push({
        backupId: parsed.backupId,
        createdAt: parsed.createdAt,
        dbSizeBytes: parsed.dbSizeBytes,
        transactionCount: parsed.transactionCount,
        auditEventCount: parsed.auditEventCount,
        attachmentCount: parsed.attachmentCount,
      });
    } catch {
      // Ignore malformed/incomplete backup folders
    }
  }

  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createLocalBackup(): Promise<BackupSummaryItem> {
  const db = getDb();
  const backupsRoot = getBackupsDir();
  const now = new Date();
  const shortId = crypto.randomBytes(3).toString("hex");
  const backupId = `backup-${makeTimestampSlug(now)}-${shortId}`;
  const stagingDir = path.join(backupsRoot, `.tmp-${backupId}`);
  const finalDir = path.join(backupsRoot, backupId);

  fs.mkdirSync(stagingDir, { recursive: true });
  const stagingAttachmentsDir = path.join(stagingDir, "attachments");
  fs.mkdirSync(stagingAttachmentsDir, { recursive: true });

  try {
    const snapshotDbPath = path.join(stagingDir, "ledger.db");
    // WAL-safe SQLite Online Backup API
    await db.backup(snapshotDbPath);

    // Inspect snapshot counts and attachment rows
    const snapDb = new Database(snapshotDbPath, { readonly: true });
    let attachmentRows: {
      id: string;
      filename: string;
      storage_path: string;
      size_bytes: number;
    }[] = [];
    let transactionCount = 0;
    let auditEventCount = 0;

    try {
      const integrity = snapDb.pragma("integrity_check", { simple: true });
      if (integrity !== "ok") {
        throw new Error("SQLite backup snapshot failed integrity_check.");
      }
      transactionCount = (
        snapDb.prepare(`SELECT COUNT(*) AS cnt FROM transactions`).get() as {
          cnt: number;
        }
      ).cnt;
      auditEventCount = (
        snapDb.prepare(`SELECT COUNT(*) AS cnt FROM audit_events`).get() as {
          cnt: number;
        }
      ).cnt;
      attachmentRows = snapDb
        .prepare(
          `SELECT id, filename, storage_path, size_bytes FROM attachments ORDER BY created_at ASC`
        )
        .all() as typeof attachmentRows;
    } finally {
      snapDb.close();
    }

    const attachmentManifest: BackupAttachmentManifestItem[] = [];
    for (const row of attachmentRows) {
      if (!row.storage_path || !fs.existsSync(row.storage_path)) {
        throw new Error(
          `Missing attachment file on disk for "${row.filename}" (${row.id}).`
        );
      }
      const destFilename = path.basename(row.storage_path);
      const destPath = path.join(stagingAttachmentsDir, destFilename);
      fs.copyFileSync(row.storage_path, destPath);
      const stat = fs.statSync(destPath);
      attachmentManifest.push({
        id: row.id,
        filename: row.filename,
        relativePath: `attachments/${destFilename}`,
        sha256: sha256File(destPath),
        sizeBytes: stat.size,
      });
    }

    const dbStat = fs.statSync(snapshotDbPath);
    const manifest: BackupManifest = {
      version: 1,
      backupId,
      createdAt: now.toISOString(),
      dbSha256: sha256File(snapshotDbPath),
      dbSizeBytes: dbStat.size,
      transactionCount,
      auditEventCount,
      attachmentCount: attachmentManifest.length,
      attachments: attachmentManifest,
    };

    fs.writeFileSync(
      path.join(stagingDir, "manifest.json"),
      JSON.stringify(manifest, null, 2),
      "utf8"
    );

    fs.renameSync(stagingDir, finalDir);

    return {
      backupId: manifest.backupId,
      createdAt: manifest.createdAt,
      dbSizeBytes: manifest.dbSizeBytes,
      transactionCount: manifest.transactionCount,
      auditEventCount: manifest.auditEventCount,
      attachmentCount: manifest.attachmentCount,
    };
  } catch (error) {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    throw error;
  }
}

export function validateBackupDirectory(backupDir: string): BackupManifest {
  const manifestPath = path.join(backupDir, "manifest.json");
  const backupDbPath = path.join(backupDir, "ledger.db");

  if (!fs.existsSync(manifestPath)) {
    throw new Error("Backup is missing manifest.json.");
  }
  if (!fs.existsSync(backupDbPath)) {
    throw new Error("Backup is missing ledger.db.");
  }

  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(
      fs.readFileSync(manifestPath, "utf8")
    ) as BackupManifest;
  } catch {
    throw new Error("Backup manifest.json is corrupted or unreadable.");
  }

  if (
    manifest.version !== 1 ||
    !manifest.backupId ||
    !manifest.dbSha256 ||
    !Array.isArray(manifest.attachments)
  ) {
    throw new Error("Backup manifest.json has an invalid format.");
  }

  const actualDbHash = sha256File(backupDbPath);
  if (actualDbHash !== manifest.dbSha256) {
    throw new Error(
      "Backup database checksum mismatch. Backup file may be corrupted."
    );
  }

  const checkDb = new Database(backupDbPath, { readonly: true });
  try {
    const integrity = checkDb.pragma("integrity_check", { simple: true });
    if (integrity !== "ok") {
      throw new Error("Backup SQLite database failed integrity_check.");
    }

    const tableRows = checkDb
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .all() as { name: string }[];
    const tableSet = new Set(tableRows.map((r) => r.name));
    for (const required of REQUIRED_TABLES) {
      if (!tableSet.has(required)) {
        throw new Error(`Backup database is missing required table "${required}".`);
      }
    }
  } finally {
    checkDb.close();
  }

  const resolvedBackupDir = path.resolve(backupDir);
  for (const att of manifest.attachments) {
    const attPath = path.resolve(path.join(backupDir, att.relativePath));
    if (!attPath.startsWith(resolvedBackupDir + path.sep)) {
      throw new Error("Backup manifest contains an unsafe attachment path.");
    }
    if (!fs.existsSync(attPath)) {
      throw new Error(
        `Backup is incomplete: missing attachment "${att.filename}".`
      );
    }
    const stat = fs.statSync(attPath);
    if (stat.size !== att.sizeBytes || sha256File(attPath) !== att.sha256) {
      throw new Error(
        `Backup attachment "${att.filename}" failed integrity verification.`
      );
    }
  }

  return manifest;
}

async function restoreValidatedBackupDir(
  backupDir: string,
  manifest: BackupManifest
): Promise<{
  restoredBackupId: string;
  recoveryBackupPath: string;
}> {
  const liveDbPath = getDbPath();
  const liveAttachmentsDir = getAttachmentsDir();
  const backupsRoot = getBackupsDir();
  const recoveryDir = path.join(
    backupsRoot,
    `pre-restore-recovery-${makeTimestampSlug(new Date())}-${crypto.randomBytes(2).toString("hex")}`
  );
  const recoveryDbPath = path.join(recoveryDir, "ledger.db");
  const recoveryAttachmentsDir = path.join(recoveryDir, "attachments");

  // 1. Preserve current database and attachments as a recovery copy before replacing
  fs.mkdirSync(recoveryDir, { recursive: true });
  const liveDb = getDb();
  await liveDb.backup(recoveryDbPath);
  copyDirRecursive(liveAttachmentsDir, recoveryAttachmentsDir);

  // 2. Close live handle before replacing files
  closeDb();

  try {
    removeWalSidecars(liveDbPath);
    fs.copyFileSync(path.join(backupDir, "ledger.db"), liveDbPath);

    fs.rmSync(liveAttachmentsDir, { recursive: true, force: true });
    fs.mkdirSync(liveAttachmentsDir, { recursive: true });

    const updatedStoragePaths: { id: string; storagePath: string }[] = [];
    for (const att of manifest.attachments) {
      const srcAtt = path.join(backupDir, att.relativePath);
      const destAtt = path.join(liveAttachmentsDir, path.basename(att.relativePath));
      fs.copyFileSync(srcAtt, destAtt);
      updatedStoragePaths.push({ id: att.id, storagePath: destAtt });
    }

    // Re-open DB, initialize PRAGMAs, and remap attachment storage_path to current attachments dir
    const reopenedDb = getDb();
    if (updatedStoragePaths.length > 0) {
      const updateStmt = reopenedDb.prepare(
        `UPDATE attachments SET storage_path = ? WHERE id = ?`
      );
      const remapTx = reopenedDb.transaction(() => {
        for (const item of updatedStoragePaths) {
          updateStmt.run(item.storagePath, item.id);
        }
      });
      remapTx.immediate();
    }

    // Verify restored state loads cleanly
    getLedgerBootstrapState();

    return {
      restoredBackupId: manifest.backupId,
      recoveryBackupPath: recoveryDir,
    };
  } catch (error) {
    // Roll back to pre-restore recovery copy on any failure
    try {
      closeDb();
      removeWalSidecars(liveDbPath);
      if (fs.existsSync(recoveryDbPath)) {
        fs.copyFileSync(recoveryDbPath, liveDbPath);
      }
      fs.rmSync(liveAttachmentsDir, { recursive: true, force: true });
      copyDirRecursive(recoveryAttachmentsDir, liveAttachmentsDir);
      getDb();
    } catch {
      // Recovery copy remains preserved on disk at recoveryDir
    }
    throw error;
  }
}

export async function restoreLocalBackup(backupId: string): Promise<{
  restoredBackupId: string;
  recoveryBackupPath: string;
}> {
  const backupDir = resolveSafeBackupDir(backupId);
  const manifest = validateBackupDirectory(backupDir);
  return restoreValidatedBackupDir(backupDir, manifest);
}

export async function exportBackupAsZipBuffer(backupId?: string): Promise<{
  backupId: string;
  filename: string;
  buffer: Buffer;
}> {
  const targetId = backupId?.trim() || (await createLocalBackup()).backupId;
  const backupDir = resolveSafeBackupDir(targetId);
  const manifest = validateBackupDirectory(backupDir);

  const zip = new AdmZip();
  zip.addLocalFile(path.join(backupDir, "manifest.json"));
  zip.addLocalFile(path.join(backupDir, "ledger.db"));

  for (const att of manifest.attachments) {
    const attFullPath = path.join(backupDir, att.relativePath);
    zip.addLocalFile(attFullPath, "attachments");
  }

  return {
    backupId: targetId,
    filename: `supplier-ledger-${targetId}.zip`,
    buffer: zip.toBuffer(),
  };
}

export async function restoreLocalBackupFromZipBuffer(
  zipBuffer: Buffer
): Promise<{
  restoredBackupId: string;
  recoveryBackupPath: string;
}> {
  if (!zipBuffer || zipBuffer.byteLength === 0) {
    throw new Error("Uploaded ZIP file is empty.");
  }

  const backupsRoot = getBackupsDir();
  const stagingDir = path.join(
    backupsRoot,
    `.zip-restore-${crypto.randomBytes(4).toString("hex")}`
  );
  const resolvedStaging = path.resolve(stagingDir);

  fs.mkdirSync(stagingDir, { recursive: true });

  try {
    let zip: AdmZip;
    try {
      zip = new AdmZip(zipBuffer);
    } catch {
      throw new Error("Invalid or corrupted ZIP archive.");
    }

    for (const entry of zip.getEntries()) {
      if (entry.isDirectory) continue;
      const normalizedEntry = entry.entryName.replace(/\\/g, "/");
      const targetPath = path.resolve(path.join(resolvedStaging, normalizedEntry));
      if (!targetPath.startsWith(resolvedStaging + path.sep)) {
        throw new Error("ZIP archive contains an unsafe file path.");
      }
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, entry.getData());
    }

    const manifest = validateBackupDirectory(stagingDir);
    return await restoreValidatedBackupDir(stagingDir, manifest);
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}
