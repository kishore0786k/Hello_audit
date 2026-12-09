import { DEFAULT_APP_SETTINGS } from "@/constants/ledger";
import {
  buildTransactionFieldChanges,
  sortAuditEventsNewestFirst,
} from "@/lib/audit";
import { getDb } from "@/lib/db";
import {
  compareTransactionsChronological,
  doesRestoringAffectSubsequentBalances,
  formatINR,
  MAX_ENTRY_PAISE,
  recalculateLedger,
} from "@/lib/finance";
import { isValidISODate } from "@/lib/formatters";
import type { AuditEvent, AuditEventType, AuditFieldChange } from "@/types/audit";
import type {
  AllowedAttachmentMimeType,
  InclusionStatus,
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

export type RestoreMode = "include_in_balance" | "reference_only";

export interface LedgerBootstrapState {
  verifiedRecords: TransactionRecordInput[];
  stagedRecords: TransactionRecordInput[];
  recalculationPending: boolean;
  pendingFromDate: string | null;
  pendingEditedIds: string[];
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
  last_verified_resulting_paise: number | null;
  inclusion_status: InclusionStatus;
  restored_at: string | null;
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

interface RecalcStateRow {
  pending: number;
  pending_from_date: string | null;
  pending_edited_ids_json: string;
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
    isMock: false,
    deletedAt: row.deleted_at,
    lastVerifiedResultingPaise: row.last_verified_resulting_paise,
    inclusionStatus: row.inclusion_status,
    restoredAt: row.restored_at,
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

  const verifiedRows = db
    .prepare(`SELECT * FROM transactions ORDER BY sequence ASC`)
    .all() as TransactionRow[];
  const verifiedRecords = verifiedRows.map((row) =>
    mapTransactionRow(row, attachmentsByTx)
  );

  const recalcRow = db
    .prepare(
      `SELECT pending, pending_from_date, pending_edited_ids_json
       FROM recalculation_state WHERE id = 1`
    )
    .get() as RecalcStateRow;

  const recalculationPending = recalcRow.pending === 1;
  const pendingEditedIds = JSON.parse(
    recalcRow.pending_edited_ids_json || "[]"
  ) as string[];

  let stagedRecords = verifiedRecords;
  if (recalculationPending) {
    const stagedRows = db
      .prepare(`SELECT * FROM staged_transactions ORDER BY sequence ASC`)
      .all() as TransactionRow[];
    if (stagedRows.length > 0) {
      stagedRecords = stagedRows.map((row) =>
        mapTransactionRow(row, attachmentsByTx)
      );
    }
  }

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
    verifiedRecords,
    stagedRecords,
    recalculationPending,
    pendingFromDate: recalcRow.pending_from_date,
    pendingEditedIds,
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
    throw new Error("Invalid monetary amounts.");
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
    const recalc = db
      .prepare(`SELECT pending FROM recalculation_state WHERE id = 1`)
      .get() as { pending: number };
    if (recalc.pending === 1) {
      throw new Error("Cannot add transaction while balance recalculation is pending.");
    }

    const maxSeqRow = db
      .prepare(`SELECT COALESCE(MAX(sequence), 0) AS max_seq FROM transactions`)
      .get() as { max_seq: number };
    const nextSequence = maxSeqRow.max_seq + 1;
    const now = new Date().toISOString();
    const txId = `tx-${nextSequence}-${Date.now()}`;
    const trimmedDesc = entry.description.trim();
    const trimmedRef = entry.invoiceReference?.trim() || null;

    db.prepare(
      `INSERT INTO transactions (
        id, sequence, tx_date, created_at, description, invoice_reference,
        billed_paise, paid_paise, deleted_at, last_verified_resulting_paise,
        inclusion_status, restored_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'included', NULL)`
    ).run(
      txId,
      nextSequence,
      entry.date,
      now,
      trimmedDesc,
      trimmedRef,
      entry.billedPaise,
      entry.paidPaise
    );

    const attachments = entry.attachments ?? [];
    if (attachments.length > 0) {
      syncTransactionAttachments(txId, attachments);
    }

    const parts: string[] = [];
    if (entry.billedPaise > 0) parts.push(`Billed ${formatINR(entry.billedPaise)}`);
    if (entry.paidPaise > 0) parts.push(`Paid ${formatINR(entry.paidPaise)}`);

    appendAuditEventsDb([
      {
        transactionId: txId,
        eventType: "transaction_created",
        timestamp: now,
        transactionDescription: trimmedDesc,
        invoiceReference: trimmedRef ?? undefined,
        changes: [],
        summaryNote: parts.join(" • "),
        isSample: false,
      },
      ...attachments.map((att) => ({
        transactionId: txId,
        eventType: "invoice_attachment_added" as const,
        timestamp: now,
        transactionDescription: trimmedDesc,
        invoiceReference: trimmedRef ?? undefined,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Attached invoice image "${att.filename}".`,
        isSample: false,
      })),
    ]);
  });

  tx.immediate();
  return getLedgerBootstrapState();
}

function insertTransactionRowsIntoTable(
  table: "transactions" | "staged_transactions",
  rows: readonly TransactionRecordInput[]
): void {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO ${table} (
      id, sequence, tx_date, created_at, description, invoice_reference,
      billed_paise, paid_paise, deleted_at, last_verified_resulting_paise,
      inclusion_status, restored_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const r of rows) {
    stmt.run(
      r.id,
      r.sequence,
      r.date,
      r.createdAt ?? new Date().toISOString(),
      r.description,
      r.invoiceReference ?? null,
      r.billedPaise,
      r.paidPaise,
      r.deletedAt ?? null,
      r.lastVerifiedResultingPaise ?? null,
      r.inclusionStatus ?? "included",
      r.restoredAt ?? null
    );
  }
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
    requiresRecalculation: boolean;
  }
): {
  outcome: "pending" | "verified" | "metadata_while_pending";
  state: LedgerBootstrapState;
} {
  if (!isValidISODate(payload.date)) {
    throw new Error("Invalid transaction date.");
  }
  validatePaisePair(payload.billedPaise, payload.paidPaise);

  const db = getDb();
  let outcome: "pending" | "verified" | "metadata_while_pending" = "verified";

  const tx = db.transaction(() => {
    const current = getLedgerBootstrapState();
    const existing = current.stagedRecords.find((r) => r.id === id);
    if (!existing) {
      throw new Error("Transaction not found.");
    }

    const trimmedDesc = payload.description.trim();
    const trimmedRef = payload.invoiceReference?.trim() || undefined;
    const changes = buildTransactionFieldChanges(existing, {
      ...payload,
      description: trimmedDesc,
      invoiceReference: trimmedRef,
    });
    const now = new Date().toISOString();

    const prevAttachments = existing.attachments ?? [];
    const nextAttachments = payload.attachments ?? prevAttachments;
    const prevAttIds = new Set(prevAttachments.map((a) => a.id));
    const nextAttIds = new Set(nextAttachments.map((a) => a.id));
    const addedAttachments = nextAttachments.filter((a) => !prevAttIds.has(a.id));
    const removedAttachments = prevAttachments.filter((a) => !nextAttIds.has(a.id));

    syncTransactionAttachments(id, nextAttachments);

    const eventsToAppend: Omit<AuditEvent, "id" | "sequence">[] = [];
    if (changes.length > 0) {
      eventsToAppend.push({
        transactionId: id,
        eventType: "transaction_updated",
        timestamp: now,
        transactionDescription: trimmedDesc,
        invoiceReference: trimmedRef,
        changes,
        isSample: false,
      });
    }
    for (const att of addedAttachments) {
      eventsToAppend.push({
        transactionId: id,
        eventType: "invoice_attachment_added",
        timestamp: now,
        transactionDescription: trimmedDesc,
        invoiceReference: trimmedRef,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Attached invoice image "${att.filename}".`,
        isSample: false,
      });
    }
    for (const att of removedAttachments) {
      eventsToAppend.push({
        transactionId: id,
        eventType: "invoice_attachment_removed",
        timestamp: now,
        transactionDescription: trimmedDesc,
        invoiceReference: trimmedRef,
        attachmentId: att.id,
        attachmentFilename: att.filename,
        changes: [],
        summaryNote: `Removed invoice image "${att.filename}".`,
        isSample: false,
      });
    }
    appendAuditEventsDb(eventsToAppend);

    if (current.recalculationPending) {
      db.prepare(
        `UPDATE staged_transactions
         SET description = ?, invoice_reference = ?
         WHERE id = ?`
      ).run(trimmedDesc, trimmedRef ?? null, id);
      outcome = "metadata_while_pending";
      return;
    }

    if (payload.requiresRecalculation) {
      db.prepare(`DELETE FROM staged_transactions`).run();
      const updatedStaged = current.stagedRecords.map((rec) =>
        rec.id === id
          ? {
              ...rec,
              date: payload.date,
              description: trimmedDesc,
              invoiceReference: trimmedRef,
              billedPaise: payload.billedPaise,
              paidPaise: payload.paidPaise,
            }
          : rec
      );
      insertTransactionRowsIntoTable("staged_transactions", updatedStaged);

      const earliestAffectedDate =
        existing.date < payload.date ? existing.date : payload.date;
      const nextFromDate =
        current.pendingFromDate && current.pendingFromDate < earliestAffectedDate
          ? current.pendingFromDate
          : earliestAffectedDate;
      const nextEditedIds = current.pendingEditedIds.includes(id)
        ? current.pendingEditedIds
        : [...current.pendingEditedIds, id];

      db.prepare(
        `UPDATE recalculation_state
         SET pending = 1, pending_from_date = ?, pending_edited_ids_json = ?
         WHERE id = 1`
      ).run(nextFromDate, JSON.stringify(nextEditedIds));

      outcome = "pending";
      return;
    }

    db.prepare(
      `UPDATE transactions
       SET tx_date = ?, description = ?, invoice_reference = ?, billed_paise = ?, paid_paise = ?
       WHERE id = ?`
    ).run(
      payload.date,
      trimmedDesc,
      trimmedRef ?? null,
      payload.billedPaise,
      payload.paidPaise,
      id
    );
    outcome = "verified";
  });

  tx.immediate();
  return { outcome, state: getLedgerBootstrapState() };
}

export function softDeleteTransactionRepo(
  id: string,
  lastVerifiedResultingPaise?: number | null
): LedgerBootstrapState {
  const db = getDb();
  const tx = db.transaction(() => {
    const recalc = db
      .prepare(`SELECT pending FROM recalculation_state WHERE id = 1`)
      .get() as { pending: number };
    if (recalc.pending === 1) {
      throw new Error("Cannot delete transaction while recalculation is pending.");
    }

    const existing = db
      .prepare(`SELECT * FROM transactions WHERE id = ?`)
      .get(id) as TransactionRow | undefined;
    if (!existing) {
      throw new Error("Transaction not found.");
    }

    const deletedAt = new Date().toISOString();
    const snapshot =
      lastVerifiedResultingPaise ??
      existing.last_verified_resulting_paise ??
      null;

    db.prepare(
      `UPDATE transactions
       SET deleted_at = ?, last_verified_resulting_paise = ?
       WHERE id = ?`
    ).run(deletedAt, snapshot, id);

    appendAuditEventsDb([
      {
        transactionId: id,
        eventType: "transaction_deleted",
        timestamp: deletedAt,
        transactionDescription: existing.description,
        invoiceReference: existing.invoice_reference ?? undefined,
        changes: [],
        summaryNote: "Soft-deleted and moved to Recycle Bin.",
        isSample: false,
      },
    ]);
  });

  tx.immediate();
  return getLedgerBootstrapState();
}

export function restoreTransactionRepo(
  id: string,
  mode: RestoreMode
): {
  outcome: "included_verified" | "included_pending" | "reference_only" | "blocked";
  state: LedgerBootstrapState;
} {
  const db = getDb();
  let outcome:
    | "included_verified"
    | "included_pending"
    | "reference_only"
    | "blocked" = "blocked";

  const tx = db.transaction(() => {
    const current = getLedgerBootstrapState();
    const existing = current.stagedRecords.find((r) => r.id === id);
    if (!existing || !existing.deletedAt) {
      outcome = "blocked";
      return;
    }

    if (mode === "include_in_balance" && current.recalculationPending) {
      outcome = "blocked";
      return;
    }

    const now = new Date().toISOString();

    if (mode === "reference_only") {
      const targetTable = current.recalculationPending
        ? "staged_transactions"
        : "transactions";
      db.prepare(
        `UPDATE ${targetTable}
         SET deleted_at = NULL, inclusion_status = 'excluded_reference', restored_at = ?
         WHERE id = ?`
      ).run(now, id);

      appendAuditEventsDb([
        {
          transactionId: id,
          eventType: "transaction_restored",
          timestamp: now,
          transactionDescription: existing.description,
          invoiceReference: existing.invoiceReference,
          changes: [],
          summaryNote: "Restored from Recycle Bin.",
          isSample: false,
        },
        {
          transactionId: id,
          eventType: "transaction_restored_reference_only",
          timestamp: now,
          transactionDescription: existing.description,
          invoiceReference: existing.invoiceReference,
          changes: [],
          summaryNote:
            "Marked Excluded from Balance — active financial totals unchanged.",
          isSample: false,
        },
      ]);

      outcome = "reference_only";
      return;
    }

    const activeRecords = current.stagedRecords.filter(
      (rec) => !rec.deletedAt && rec.inclusionStatus !== "excluded_reference"
    );
    const restoredCandidate: TransactionRecordInput = {
      ...existing,
      deletedAt: null,
      inclusionStatus: "included",
      restoredAt: now,
    };

    const requiresRecalculation = doesRestoringAffectSubsequentBalances(
      activeRecords,
      restoredCandidate
    );

    appendAuditEventsDb([
      {
        transactionId: id,
        eventType: "transaction_restored",
        timestamp: now,
        transactionDescription: existing.description,
        invoiceReference: existing.invoiceReference,
        changes: [],
        summaryNote: "Restored from Recycle Bin.",
        isSample: false,
      },
      {
        transactionId: id,
        eventType: "transaction_included_in_balance",
        timestamp: now,
        transactionDescription: existing.description,
        invoiceReference: existing.invoiceReference,
        changes: [],
        summaryNote: requiresRecalculation
          ? "Included in balance — historical recalculation pending."
          : "Included in active financial balance.",
        isSample: false,
      },
    ]);

    if (requiresRecalculation) {
      db.prepare(`DELETE FROM staged_transactions`).run();
      const nextRecords = current.stagedRecords.map((rec) =>
        rec.id === id ? restoredCandidate : rec
      );
      insertTransactionRowsIntoTable("staged_transactions", nextRecords);

      const nextFromDate =
        current.pendingFromDate &&
        current.pendingFromDate < restoredCandidate.date
          ? current.pendingFromDate
          : restoredCandidate.date;
      const nextEditedIds = current.pendingEditedIds.includes(id)
        ? current.pendingEditedIds
        : [...current.pendingEditedIds, id];

      db.prepare(
        `UPDATE recalculation_state
         SET pending = 1, pending_from_date = ?, pending_edited_ids_json = ?
         WHERE id = 1`
      ).run(nextFromDate, JSON.stringify(nextEditedIds));

      outcome = "included_pending";
      return;
    }

    db.prepare(
      `UPDATE transactions
       SET deleted_at = NULL, inclusion_status = 'included', restored_at = ?
       WHERE id = ?`
    ).run(now, id);
    outcome = "included_verified";
  });

  tx.immediate();
  return { outcome, state: getLedgerBootstrapState() };
}

export function confirmRecalculationRepo(): LedgerBootstrapState {
  const db = getDb();
  const tx = db.transaction(() => {
    const current = getLedgerBootstrapState();
    if (!current.recalculationPending) {
      return;
    }

    const sortedVerified = [...current.stagedRecords].sort((a, b) =>
      compareTransactionsChronological(a, b)
    );
    const nextLedger = recalculateLedger(sortedVerified);

    db.prepare(`DELETE FROM transactions`).run();
    insertTransactionRowsIntoTable("transactions", sortedVerified);
    db.prepare(`DELETE FROM staged_transactions`).run();
    db.prepare(
      `UPDATE recalculation_state
       SET pending = 0, pending_from_date = NULL, pending_edited_ids_json = '[]'
       WHERE id = 1`
    ).run();

    appendAuditEventsDb([
      {
        transactionId: current.pendingEditedIds[0] ?? "ledger",
        eventType: "balance_recalculation_completed",
        timestamp: new Date().toISOString(),
        transactionDescription: "Ledger chronological balance recalculation",
        changes: [],
        summaryNote: `Verified Supplier Credit Balance: ${formatINR(nextLedger.summary.outstandingPayablePaise)}`,
        isSample: false,
      },
    ]);
  });

  tx.immediate();
  return getLedgerBootstrapState();
}

export function discardPendingChangesRepo(): LedgerBootstrapState {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM staged_transactions`).run();
    db.prepare(
      `UPDATE recalculation_state
       SET pending = 0, pending_from_date = NULL, pending_edited_ids_json = '[]'
       WHERE id = 1`
    ).run();
  });

  tx.immediate();
  return getLedgerBootstrapState();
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
