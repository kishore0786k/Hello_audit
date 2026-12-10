import { DEFAULT_APP_SETTINGS } from "@/constants/ledger";
import {
  buildTransactionFieldChanges,
  sortAuditEventsNewestFirst,
} from "@/lib/audit";
import { getDb } from "@/lib/db";
import { MAX_ENTRY_PAISE } from "@/lib/finance";
import { isValidISODate } from "@/lib/formatters";
import type { AuditEvent, AuditEventType, AuditFieldChange } from "@/types/audit";
import type {
  AllowedAttachmentMimeType,
  InvoiceAttachment,
  TransactionRecordInput,
} from "@/types/ledger";
import type {
  AppSettings,
  BusinessSettings,
  DateFormatOption,
  SupplierSettings,
  ThemeOption,
} from "@/types/settings";

export interface LedgerBootstrapState {
  records: TransactionRecordInput[];
  auditEvents: AuditEvent[];
  settings: AppSettings;
}

interface TransactionRow {
  id: string;
  sequence: number;
  tx_date: string;
  created_at: string;
  description: string;
  invoice_reference: string | null;
  billed_paise: number;
  paid_paise: number;
  deleted_at: string | null;
}

interface AttachmentRow {
  id: string;
  transaction_id: string;
  filename: string;
  mime_type: AllowedAttachmentMimeType;
  size_bytes: number;
  storage_path: string;
  created_at: string;
}

interface AuditRow {
  id: string;
  sequence: number;
  transaction_id: string;
  event_type: AuditEventType;
  timestamp: string;
  transaction_description: string;
  invoice_reference: string | null;
  attachment_id: string | null;
  attachment_filename: string | null;
  changes_json: string;
  summary_note: string | null;
}

interface SettingsRow {
  date_format: DateFormatOption;
  time_zone: "Asia/Kolkata";
  currency: "INR";
  theme: ThemeOption;
  supplier_json: string;
  business_json: string;
}

function mapAttachmentRow(row: AttachmentRow): InvoiceAttachment {
  return {
    id: row.id,
    transactionId: row.transaction_id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    previewUrl: `/api/attachments/${encodeURIComponent(row.id)}`,
    createdAt: row.created_at,
  };
}

function mapTransactionRow(
  row: TransactionRow,
  attachmentsByTx: Map<string, InvoiceAttachment[]>
): TransactionRecordInput {
  return {
    id: row.id,
    sequence: row.sequence,
    date: row.tx_date,
    createdAt: row.created_at,
    description: row.description,
    invoiceReference: row.invoice_reference ?? undefined,
    billedPaise: row.billed_paise,
    paidPaise: row.paid_paise,
    attachments: attachmentsByTx.get(row.id) ?? [],
    deletedAt: row.deleted_at,
  };
}

function loadAttachmentsMap(): Map<string, InvoiceAttachment[]> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at
       FROM attachments
       ORDER BY created_at ASC`
    )
    .all() as AttachmentRow[];

  const map = new Map<string, InvoiceAttachment[]>();
  for (const row of rows) {
    const list = map.get(row.transaction_id) ?? [];
    list.push(mapAttachmentRow(row));
    map.set(row.transaction_id, list);
  }
  return map;
}

function appendAuditEventsDb(
  events: Omit<AuditEvent, "id" | "sequence">[]
): void {
  if (events.length === 0) return;
  const db = getDb();
  const maxRow = db
    .prepare(`SELECT COALESCE(MAX(sequence), 0) AS max_seq FROM audit_events`)
    .get() as { max_seq: number };
  let nextSeq = maxRow.max_seq + 1;

  const insertStmt = db.prepare(
    `INSERT INTO audit_events (
      id, sequence, transaction_id, event_type, timestamp,
      transaction_description, invoice_reference, attachment_id,
      attachment_filename, changes_json, summary_note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const ev of events) {
    const seq = nextSeq++;
    insertStmt.run(
      `audit-${seq}`,
      seq,
      ev.transactionId,
      ev.eventType,
      ev.timestamp,
      ev.transactionDescription,
      ev.invoiceReference ?? null,
      ev.attachmentId ?? null,
      ev.attachmentFilename ?? null,
      JSON.stringify(ev.changes ?? []),
      ev.summaryNote ?? null
    );
  }
}

function syncTransactionAttachments(
  transactionId: string,
  nextAttachments: readonly InvoiceAttachment[]
): void {
  const db = getDb();
  const existingRows = db
    .prepare(`SELECT id FROM attachments WHERE transaction_id = ?`)
    .all(transactionId) as { id: string }[];
  const nextIds = new Set(nextAttachments.map((a) => a.id));

  const deleteStmt = db.prepare(`DELETE FROM attachments WHERE id = ?`);
  for (const row of existingRows) {
    if (!nextIds.has(row.id)) {
      deleteStmt.run(row.id);
    }
  }

  const updateTxStmt = db.prepare(
    `UPDATE attachments SET transaction_id = ? WHERE id = ?`
  );
  const upsertFallbackStmt = db.prepare(
    `INSERT OR IGNORE INTO attachments (
      id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  for (const att of nextAttachments) {
    const updated = updateTxStmt.run(transactionId, att.id);
    if (updated.changes === 0) {
      upsertFallbackStmt.run(
        att.id,
        transactionId,
        att.filename,
        att.mimeType,
        att.sizeBytes,
        att.previewUrl,
        att.createdAt
      );
    }
  }
}

export function getLedgerBootstrapState(): LedgerBootstrapState {
  const db = getDb();
  const attachmentsByTx = loadAttachmentsMap();

  const rows = db
    .prepare(
      `SELECT id, sequence, tx_date, created_at, description, invoice_reference,
              billed_paise, paid_paise, deleted_at
       FROM transactions
       ORDER BY sequence ASC`
    )
    .all() as TransactionRow[];
  const records = rows.map((row) => mapTransactionRow(row, attachmentsByTx));

  const auditRows = db
    .prepare(`SELECT * FROM audit_events ORDER BY sequence DESC`)
    .all() as AuditRow[];
  const auditEvents = sortAuditEventsNewestFirst(
    auditRows.map((row) => ({
      id: row.id,
      sequence: row.sequence,
      transactionId: row.transaction_id,
      eventType: row.event_type,
      timestamp: row.timestamp,
      transactionDescription: row.transaction_description,
      invoiceReference: row.invoice_reference ?? undefined,
      attachmentId: row.attachment_id ?? undefined,
      attachmentFilename: row.attachment_filename ?? undefined,
      changes: JSON.parse(row.changes_json || "[]") as AuditFieldChange[],
      summaryNote: row.summary_note ?? undefined,
      isSample: false,
    }))
  );

  const settingsRow = db
    .prepare(`SELECT * FROM app_settings WHERE id = 1`)
    .get() as SettingsRow | undefined;

  const settings: AppSettings = settingsRow
    ? {
        general: {
          dateFormat: settingsRow.date_format,
          timeZone: settingsRow.time_zone,
          currency: settingsRow.currency,
        },
        supplier: JSON.parse(settingsRow.supplier_json) as SupplierSettings,
        business: JSON.parse(settingsRow.business_json) as BusinessSettings,
        appearance: {
          theme: settingsRow.theme,
        },
      }
    : DEFAULT_APP_SETTINGS;

  return {
    records,
    auditEvents,
    settings,
  };
}

function validatePaisePair(billedPaise: number, paidPaise: number): void {
  if (
    !Number.isSafeInteger(billedPaise) ||
    !Number.isSafeInteger(paidPaise) ||
    billedPaise < 0 ||
    paidPaise < 0 ||
    billedPaise > MAX_ENTRY_PAISE ||
    paidPaise > MAX_ENTRY_PAISE ||
    (billedPaise === 0 && paidPaise === 0)
  ) {
    throw new Error("Invalid billed or paid amount.");
  }
}

export function addTransactionRepo(entry: {
  date: string;
  description: string;
  invoiceReference?: string;
  billedPaise: number;
  paidPaise: number;
  attachments?: InvoiceAttachment[];
}): LedgerBootstrapState {
  if (!isValidISODate(entry.date)) {
    throw new Error("Invalid transaction date.");
  }
  validatePaisePair(entry.billedPaise, entry.paidPaise);

  const db = getDb();
  const tx = db.transaction(() => {
    const maxRow = db
      .prepare(`SELECT COALESCE(MAX(sequence), 0) AS max_seq FROM transactions`)
      .get() as { max_seq: number };
    const nextSequence = maxRow.max_seq + 1;
    const id = `tx-${Date.now()}-${nextSequence}`;
    const nowIso = new Date().toISOString();
    const trimmedDesc = entry.description.trim();
    const trimmedRef = entry.invoiceReference?.trim() || null;

    db.prepare(
      `INSERT INTO transactions (
        id, sequence, tx_date, created_at, description, invoice_reference,
        billed_paise, paid_paise, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`
    ).run(
      id,
      nextSequence,
      entry.date,
      nowIso,
      trimmedDesc,
      trimmedRef,
      entry.billedPaise,
      entry.paidPaise
    );

    const attachments = entry.attachments ?? [];
    syncTransactionAttachments(id, attachments);

    const events: Omit<AuditEvent, "id" | "sequence">[] = [
      {
        transactionId: id,
        eventType: "transaction_created",
        timestamp: nowIso,
        transactionDescription: trimmedDesc,
        invoiceReference: trimmedRef ?? undefined,
        changes: [],
        summaryNote: "New transaction added to ledger.",
      },
    ];

    for (const att of attachments) {
      events.push({
        transactionId: id,
        eventType: "invoice_attachment_added",
        timestamp: nowIso,
        transactionDescription: trimmedDesc,
        invoiceReference: trimmedRef ?? undefined,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Attached invoice file "${att.filename}".`,
      });
    }

    appendAuditEventsDb(events);
  });

  tx.immediate();
  return getLedgerBootstrapState();
}

export function updateTransactionRepo(
  id: string,
  payload: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments?: InvoiceAttachment[];
  }
): { state: LedgerBootstrapState } {
  if (!isValidISODate(payload.date)) {
    throw new Error("Invalid transaction date.");
  }
  validatePaisePair(payload.billedPaise, payload.paidPaise);

  const db = getDb();
  const tx = db.transaction(() => {
    const current = getLedgerBootstrapState();
    const existing = current.records.find((r) => r.id === id);
    if (!existing) {
      throw new Error("Transaction not found.");
    }

    const nowIso = new Date().toISOString();
    const trimmedDescription = payload.description.trim();
    const trimmedInvoiceReference =
      payload.invoiceReference?.trim() || undefined;
    const nextAttachments = payload.attachments ?? existing.attachments ?? [];

    const existingAttachmentIds = new Set(
      (existing.attachments ?? []).map((a) => a.id)
    );
    const nextAttachmentIds = new Set(nextAttachments.map((a) => a.id));

    const addedAttachments = nextAttachments.filter(
      (a) => !existingAttachmentIds.has(a.id)
    );
    const removedAttachments = (existing.attachments ?? []).filter(
      (a) => !nextAttachmentIds.has(a.id)
    );

    const changes = buildTransactionFieldChanges(existing, {
      date: payload.date,
      description: trimmedDescription,
      invoiceReference: trimmedInvoiceReference,
      billedPaise: payload.billedPaise,
      paidPaise: payload.paidPaise,
    });

    db.prepare(
      `UPDATE transactions
       SET tx_date = ?, description = ?, invoice_reference = ?,
           billed_paise = ?, paid_paise = ?
       WHERE id = ?`
    ).run(
      payload.date,
      trimmedDescription,
      trimmedInvoiceReference ?? null,
      payload.billedPaise,
      payload.paidPaise,
      id
    );

    syncTransactionAttachments(id, nextAttachments);

    const events: Omit<AuditEvent, "id" | "sequence">[] = [];
    if (changes.length > 0) {
      events.push({
        transactionId: id,
        eventType: "transaction_updated",
        timestamp: nowIso,
        transactionDescription: trimmedDescription,
        invoiceReference: trimmedInvoiceReference,
        changes,
        summaryNote: "Transaction updated and running balances recalculated.",
      });
    }

    for (const att of addedAttachments) {
      events.push({
        transactionId: id,
        eventType: "invoice_attachment_added",
        timestamp: nowIso,
        transactionDescription: trimmedDescription,
        invoiceReference: trimmedInvoiceReference,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Attached invoice file "${att.filename}".`,
      });
    }

    for (const att of removedAttachments) {
      events.push({
        transactionId: id,
        eventType: "invoice_attachment_removed",
        timestamp: nowIso,
        transactionDescription: trimmedDescription,
        invoiceReference: trimmedInvoiceReference,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Removed invoice file "${att.filename}".`,
      });
    }

    appendAuditEventsDb(events);
  });

  tx.immediate();
  return { state: getLedgerBootstrapState() };
}

export function softDeleteTransactionRepo(id: string): LedgerBootstrapState {
  const db = getDb();
  const tx = db.transaction(() => {
    const current = getLedgerBootstrapState();
    const target = current.records.find((r) => r.id === id);
    if (!target || target.deletedAt) {
      throw new Error("Active transaction not found.");
    }

    const nowIso = new Date().toISOString();
    db.prepare(`UPDATE transactions SET deleted_at = ? WHERE id = ?`).run(
      nowIso,
      id
    );

    appendAuditEventsDb([
      {
        transactionId: target.id,
        eventType: "transaction_deleted",
        timestamp: nowIso,
        transactionDescription: target.description,
        invoiceReference: target.invoiceReference,
        changes: [],
        summaryNote:
          "Transaction moved to Recycle Bin and excluded from active balance.",
      },
    ]);
  });

  tx.immediate();
  return getLedgerBootstrapState();
}

export function restoreTransactionRepo(id: string): {
  state: LedgerBootstrapState;
} {
  const db = getDb();
  const tx = db.transaction(() => {
    const current = getLedgerBootstrapState();
    const existing = current.records.find((r) => r.id === id);
    if (!existing || !existing.deletedAt) {
      throw new Error("Deleted transaction not found.");
    }

    const nowIso = new Date().toISOString();
    db.prepare(`UPDATE transactions SET deleted_at = NULL WHERE id = ?`).run(id);

    appendAuditEventsDb([
      {
        transactionId: id,
        eventType: "transaction_restored",
        timestamp: nowIso,
        transactionDescription: existing.description,
        invoiceReference: existing.invoiceReference,
        changes: [],
        summaryNote:
          "Transaction restored from Recycle Bin and balances recalculated.",
      },
    ]);
  });

  tx.immediate();
  return { state: getLedgerBootstrapState() };
}

export function updateSettingsRepo(patch: {
  dateFormat?: DateFormatOption;
  theme?: ThemeOption;
  supplier?: SupplierSettings;
  business?: BusinessSettings;
}): LedgerBootstrapState {
  const db = getDb();
  const tx = db.transaction(() => {
    const current = getLedgerBootstrapState().settings;
    const nextDateFormat = patch.dateFormat ?? current.general.dateFormat;
    const nextTheme = patch.theme ?? current.appearance.theme;
    const nextSupplier = patch.supplier ?? current.supplier;
    const nextBusiness = patch.business ?? current.business;

    db.prepare(
      `UPDATE app_settings
       SET date_format = ?, theme = ?, supplier_json = ?, business_json = ?
       WHERE id = 1`
    ).run(
      nextDateFormat,
      nextTheme,
      JSON.stringify(nextSupplier),
      JSON.stringify(nextBusiness)
    );
  });

  tx.immediate();
  return getLedgerBootstrapState();
}

export function saveUploadedAttachmentRecord(
  attachment: InvoiceAttachment,
  storagePath: string
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO attachments (
      id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    attachment.id,
    attachment.transactionId,
    attachment.filename,
    attachment.mimeType,
    attachment.sizeBytes,
    storagePath,
    attachment.createdAt
  );
}

export function getAttachmentRecordById(id: string): AttachmentRow | undefined {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM attachments WHERE id = ?`)
    .get(id) as AttachmentRow | undefined;
}
