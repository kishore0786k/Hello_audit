import crypto from "node:crypto";
import AdmZip from "adm-zip";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildAuditHistoryCsv,
  buildTransactionsCsv,
  getExportDateStamp,
} from "@/lib/export-csv";
import {
  downloadCloudAttachment,
  getCloudLedgerBootstrapState,
} from "@/lib/supabase-repository";

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

/**
 * Builds a verified ZIP archive from Supabase PostgreSQL + Storage containing
 * readable CSV exports, structured JSON data, SHA-256 manifest, and original invoice files.
 */
export async function buildCloudBackupZip(
  supabase: SupabaseClient,
  userId: string
): Promise<{ filename: string; buffer: Buffer }> {
  const state = await getCloudLedgerBootstrapState(supabase, userId);
  const zip = new AdmZip();

  const transactionsCsv = Buffer.from(buildTransactionsCsv(state), "utf8");
  const auditCsv = Buffer.from(buildAuditHistoryCsv(state), "utf8");
  const ledgerJson = Buffer.from(JSON.stringify(state, null, 2), "utf8");

  zip.addFile("transactions.csv", transactionsCsv);
  zip.addFile("audit-history.csv", auditCsv);
  zip.addFile("ledger-data.json", ledgerJson);

  const attachmentManifest: {
    id: string;
    transactionId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    zipPath: string;
  }[] = [];

  for (const record of state.records) {
    for (const att of record.attachments ?? []) {
      const downloaded = await downloadCloudAttachment(supabase, userId, att.id);
      if (!downloaded) continue;
      const safeName = att.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
      const zipPath = `attachments/${att.id}-${safeName}`;
      zip.addFile(zipPath, downloaded.data);
      attachmentManifest.push({
        id: att.id,
        transactionId: record.id,
        filename: att.filename,
        mimeType: att.mimeType,
        sizeBytes: downloaded.data.byteLength,
        sha256: sha256Buffer(downloaded.data),
        zipPath,
      });
    }
  }

  const manifest = {
    version: 1,
    source: "supabase",
    createdAt: new Date().toISOString(),
    transactionCount: state.records.length,
    auditEventCount: state.auditEvents.length,
    attachmentCount: attachmentManifest.length,
    transactionsCsvSha256: sha256Buffer(transactionsCsv),
    auditCsvSha256: sha256Buffer(auditCsv),
    ledgerJsonSha256: sha256Buffer(ledgerJson),
    attachments: attachmentManifest,
  };

  zip.addFile(
    "manifest.json",
    Buffer.from(JSON.stringify(manifest, null, 2), "utf8")
  );

  return {
    filename: `supplier-ledger-cloud-backup-${getExportDateStamp()}.zip`,
    buffer: zip.toBuffer(),
  };
}
