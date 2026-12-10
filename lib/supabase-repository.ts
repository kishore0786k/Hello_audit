import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_APP_SETTINGS } from "@/constants/ledger";
import { sortAuditEventsNewestFirst } from "@/lib/audit";
import { MAX_ENTRY_PAISE } from "@/lib/finance";
import { isValidISODate } from "@/lib/formatters";
import type { LedgerBootstrapState } from "@/lib/ledger-repository";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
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

export const CLOUD_ATTACHMENTS_BUCKET = "invoice-attachments";

const EXT_BY_MIME: Record<AllowedAttachmentMimeType, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

interface CloudTxRow {
  id: string;
  tx_date: string;
  created_at: string;
  description: string;
  invoice_reference: string | null;
  billed_paise: number;
  paid_paise: number;
  deleted_at: string | null;
}

interface CloudAttachmentRow {
  id: string;
  transaction_id: string;
  filename: string;
  mime_type: AllowedAttachmentMimeType;
  size_bytes: number;
  storage_path: string;
  created_at: string;
}

interface CloudAuditRow {
  id: string;
  sequence: number;
  transaction_id: string;
  event_type: AuditEventType;
  timestamp: string;
  transaction_description: string;
  invoice_reference: string | null;
  attachment_id: string | null;
  attachment_filename: string | null;
  changes_json: AuditFieldChange[];
  summary_note: string | null;
}

interface CloudSettingsRow {
  date_format: DateFormatOption;
  time_zone: "Asia/Kolkata";
  currency: "INR";
  theme: ThemeOption;
  supplier_json: SupplierSettings;
  business_json: BusinessSettings;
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

function buildStoragePath(
  userId: string,
  transactionId: string,
  attachmentId: string,
  mimeType: AllowedAttachmentMimeType
): string {
  return `${userId}/${transactionId}/${attachmentId}${EXT_BY_MIME[mimeType]}`;
}

async function ensureCloudSettings(
  supabase: SupabaseClient,
  userId: string
): Promise<AppSettings> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("*")
    .eq("owner_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load settings: ${error.message}`);
  }

  if (data) {
    const row = data as CloudSettingsRow;
    return {
      general: {
        dateFormat: row.date_format,
        timeZone: row.time_zone,
        currency: row.currency,
      },
      supplier: row.supplier_json,
      business: row.business_json,
      appearance: {
        theme: row.theme,
      },
    };
  }

  const { error: insertError } = await supabase.from("app_settings").insert({
    owner_id: userId,
    date_format: DEFAULT_APP_SETTINGS.general.dateFormat,
    time_zone: DEFAULT_APP_SETTINGS.general.timeZone,
    currency: DEFAULT_APP_SETTINGS.general.currency,
    theme: DEFAULT_APP_SETTINGS.appearance.theme,
    supplier_json: DEFAULT_APP_SETTINGS.supplier,
    business_json: DEFAULT_APP_SETTINGS.business,
  });

  if (insertError) {
    throw new Error(`Failed to initialize settings: ${insertError.message}`);
  }

  return DEFAULT_APP_SETTINGS;
}

export async function getCloudLedgerBootstrapState(
  supabase: SupabaseClient,
  userId: string
): Promise<LedgerBootstrapState> {
  const [txRes, attRes, auditRes, settings] = await Promise.all([
    supabase
      .from("transactions")
      .select(
        "id, tx_date, created_at, description, invoice_reference, billed_paise, paid_paise, deleted_at"
      )
      .eq("owner_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("attachments")
      .select(
        "id, transaction_id, filename, mime_type, size_bytes, storage_path, created_at"
      )
      .eq("owner_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("audit_events")
      .select(
        "id, sequence, transaction_id, event_type, timestamp, transaction_description, invoice_reference, attachment_id, attachment_filename, changes_json, summary_note"
      )
      .eq("owner_id", userId)
      .order("timestamp", { ascending: false })
      .order("sequence", { ascending: false }),
    ensureCloudSettings(supabase, userId),
  ]);

  if (txRes.error) {
    throw new Error(`Failed to load transactions: ${txRes.error.message}`);
  }
  if (attRes.error) {
    throw new Error(`Failed to load attachments: ${attRes.error.message}`);
  }
  if (auditRes.error) {
    throw new Error(`Failed to load audit events: ${auditRes.error.message}`);
  }

  const attachmentsByTx = new Map<string, InvoiceAttachment[]>();
  for (const row of (attRes.data ?? []) as CloudAttachmentRow[]) {
    const list = attachmentsByTx.get(row.transaction_id) ?? [];
    list.push({
      id: row.id,
      transactionId: row.transaction_id,
      filename: row.filename,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      previewUrl: `/api/attachments/${encodeURIComponent(row.id)}`,
      createdAt: row.created_at,
    });
    attachmentsByTx.set(row.transaction_id, list);
  }

  const records: TransactionRecordInput[] = (
    (txRes.data ?? []) as CloudTxRow[]
  ).map((row, idx) => ({
    id: row.id,
    sequence: idx + 1,
    date: row.tx_date,
    createdAt: row.created_at,
    description: row.description,
    invoiceReference: row.invoice_reference ?? undefined,
    billedPaise: row.billed_paise,
    paidPaise: row.paid_paise,
    attachments: attachmentsByTx.get(row.id) ?? [],
    deletedAt: row.deleted_at,
  }));

  const auditEvents: AuditEvent[] = sortAuditEventsNewestFirst(
    ((auditRes.data ?? []) as CloudAuditRow[]).map((row) => ({
      id: row.id,
      sequence: row.sequence,
      transactionId: row.transaction_id,
      eventType: row.event_type,
      timestamp: row.timestamp,
      transactionDescription: row.transaction_description,
      invoiceReference: row.invoice_reference ?? undefined,
      attachmentId: row.attachment_id ?? undefined,
      attachmentFilename: row.attachment_filename ?? undefined,
      changes: Array.isArray(row.changes_json) ? row.changes_json : [],
      summaryNote: row.summary_note ?? undefined,
      isSample: false,
    }))
  );

  return {
    records,
    auditEvents,
    settings,
  };
}

async function attachPendingFilesToTransaction(
  supabase: SupabaseClient,
  userId: string,
  transactionId: string,
  attachments: readonly InvoiceAttachment[]
): Promise<void> {
  for (const att of attachments) {
    const finalPath = buildStoragePath(
      userId,
      transactionId,
      att.id,
      att.mimeType
    );
    const pendingPath = buildStoragePath(
      userId,
      "pending",
      att.id,
      att.mimeType
    );

    const adminStorage = createSupabaseAdminClient().storage;
    const { error: moveError } = await adminStorage
      .from(CLOUD_ATTACHMENTS_BUCKET)
      .move(pendingPath, finalPath);

    if (moveError && !/not found/i.test(moveError.message)) {
      throw new Error(`Failed to finalize attachment file: ${moveError.message}`);
    }

    const { error: insertError } = await supabase.from("attachments").insert({
      id: att.id,
      owner_id: userId,
      transaction_id: transactionId,
      filename: att.filename,
      mime_type: att.mimeType,
      size_bytes: att.sizeBytes,
      storage_path: finalPath,
      created_at: att.createdAt,
    });

    if (insertError) {
      throw new Error(`Failed to save attachment metadata: ${insertError.message}`);
    }
  }
}

export async function addCloudTransaction(
  supabase: SupabaseClient,
  userId: string,
  entry: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments?: InvoiceAttachment[];
  }
): Promise<LedgerBootstrapState> {
  if (!isValidISODate(entry.date)) {
    throw new Error("Invalid transaction date.");
  }
  validatePaisePair(entry.billedPaise, entry.paidPaise);

  const txId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  const { error } = await supabase.from("transactions").insert({
    id: txId,
    owner_id: userId,
    tx_date: entry.date,
    created_at: nowIso,
    updated_at: nowIso,
    description: entry.description.trim(),
    invoice_reference: entry.invoiceReference?.trim() || null,
    billed_paise: entry.billedPaise,
    paid_paise: entry.paidPaise,
    deleted_at: null,
  });

  if (error) {
    throw new Error(`Failed to add transaction: ${error.message}`);
  }

  if (entry.attachments && entry.attachments.length > 0) {
    await attachPendingFilesToTransaction(
      supabase,
      userId,
      txId,
      entry.attachments
    );
  }

  return getCloudLedgerBootstrapState(supabase, userId);
}

export async function updateCloudTransaction(
  supabase: SupabaseClient,
  userId: string,
  id: string,
  payload: {
    date: string;
    description: string;
    invoiceReference?: string;
    billedPaise: number;
    paidPaise: number;
    attachments?: InvoiceAttachment[];
  }
): Promise<{ state: LedgerBootstrapState }> {
  if (!isValidISODate(payload.date)) {
    throw new Error("Invalid transaction date.");
  }
  validatePaisePair(payload.billedPaise, payload.paidPaise);

  const { error: updateError } = await supabase
    .from("transactions")
    .update({
      tx_date: payload.date,
      description: payload.description.trim(),
      invoice_reference: payload.invoiceReference?.trim() || null,
      billed_paise: payload.billedPaise,
      paid_paise: payload.paidPaise,
    })
    .eq("id", id)
    .eq("owner_id", userId);

  if (updateError) {
    throw new Error(`Failed to update transaction: ${updateError.message}`);
  }

  if (payload.attachments) {
    const { data: existingRows, error: existingErr } = await supabase
      .from("attachments")
      .select("id, storage_path")
      .eq("owner_id", userId)
      .eq("transaction_id", id);

    if (existingErr) {
      throw new Error(`Failed to load attachments: ${existingErr.message}`);
    }

    const existingList = (existingRows ?? []) as {
      id: string;
      storage_path: string;
    }[];
    const existingIds = new Set(existingList.map((r) => r.id));
    const nextIds = new Set(payload.attachments.map((a) => a.id));

    const removed = existingList.filter((r) => !nextIds.has(r.id));
    if (removed.length > 0) {
      const { error: delErr } = await supabase
        .from("attachments")
        .delete()
        .eq("owner_id", userId)
        .in(
          "id",
          removed.map((r) => r.id)
        );
      if (delErr) {
        throw new Error(`Failed to remove attachment: ${delErr.message}`);
      }
      const adminStorage = createSupabaseAdminClient().storage;
      await adminStorage
        .from(CLOUD_ATTACHMENTS_BUCKET)
        .remove(removed.map((r) => r.storage_path));
    }

    const added = payload.attachments.filter((a) => !existingIds.has(a.id));
    if (added.length > 0) {
      await attachPendingFilesToTransaction(supabase, userId, id, added);
    }
  }

  return { state: await getCloudLedgerBootstrapState(supabase, userId) };
}

export async function softDeleteCloudTransaction(
  supabase: SupabaseClient,
  userId: string,
  id: string
): Promise<LedgerBootstrapState> {
  const { error } = await supabase
    .from("transactions")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_id", userId)
    .is("deleted_at", null);

  if (error) {
    throw new Error(`Failed to delete transaction: ${error.message}`);
  }

  return getCloudLedgerBootstrapState(supabase, userId);
}

export async function restoreCloudTransaction(
  supabase: SupabaseClient,
  userId: string,
  id: string
): Promise<{ state: LedgerBootstrapState }> {
  const { error } = await supabase
    .from("transactions")
    .update({ deleted_at: null })
    .eq("id", id)
    .eq("owner_id", userId)
    .not("deleted_at", "is", null);

  if (error) {
    throw new Error(`Failed to restore transaction: ${error.message}`);
  }

  return { state: await getCloudLedgerBootstrapState(supabase, userId) };
}

export async function updateCloudSettings(
  supabase: SupabaseClient,
  userId: string,
  patch: {
    dateFormat?: DateFormatOption;
    theme?: ThemeOption;
    supplier?: SupplierSettings;
    business?: BusinessSettings;
  }
): Promise<LedgerBootstrapState> {
  const current = await ensureCloudSettings(supabase, userId);
  const { error } = await supabase
    .from("app_settings")
    .update({
      date_format: patch.dateFormat ?? current.general.dateFormat,
      theme: patch.theme ?? current.appearance.theme,
      supplier_json: patch.supplier ?? current.supplier,
      business_json: patch.business ?? current.business,
    })
    .eq("owner_id", userId);

  if (error) {
    throw new Error(`Failed to update settings: ${error.message}`);
  }

  return getCloudLedgerBootstrapState(supabase, userId);
}

export async function uploadCloudAttachment(
  supabase: SupabaseClient,
  userId: string,
  params: {
    fileBuffer: Buffer;
    filename: string;
    mimeType: AllowedAttachmentMimeType;
    sizeBytes: number;
    transactionId: string;
  }
): Promise<InvoiceAttachment> {
  const id = crypto.randomUUID();
  const txFolder =
    params.transactionId && params.transactionId !== "pending"
      ? params.transactionId
      : "pending";
  const storagePath = buildStoragePath(userId, txFolder, id, params.mimeType);

  const { error: uploadError } = await supabase.storage
    .from(CLOUD_ATTACHMENTS_BUCKET)
    .upload(storagePath, params.fileBuffer, {
      contentType: params.mimeType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Storage upload failed: ${uploadError.message}`);
  }

  return {
    id,
    transactionId: txFolder,
    filename: params.filename,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    previewUrl: `/api/attachments/${encodeURIComponent(id)}`,
    createdAt: new Date().toISOString(),
  };
}

export async function downloadCloudAttachment(
  supabase: SupabaseClient,
  userId: string,
  attachmentId: string
): Promise<{ data: Buffer; mimeType: string; filename: string } | null> {
  const { data: row, error } = await supabase
    .from("attachments")
    .select("storage_path, mime_type, filename")
    .eq("id", attachmentId)
    .eq("owner_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to look up attachment: ${error.message}`);
  }

  if (row) {
    const { data: blob, error: dlErr } = await supabase.storage
      .from(CLOUD_ATTACHMENTS_BUCKET)
      .download(row.storage_path);
    if (dlErr || !blob) return null;
    return {
      data: Buffer.from(await blob.arrayBuffer()),
      mimeType: row.mime_type,
      filename: row.filename,
    };
  }

  // Fallback for newly uploaded pending attachments before transaction save
  const { data: pendingFiles } = await supabase.storage
    .from(CLOUD_ATTACHMENTS_BUCKET)
    .list(`${userId}/pending`, { search: attachmentId });

  const match = (pendingFiles ?? []).find((f) => f.name.startsWith(attachmentId));
  if (!match) return null;

  const { data: blob, error: dlErr } = await supabase.storage
    .from(CLOUD_ATTACHMENTS_BUCKET)
    .download(`${userId}/pending/${match.name}`);
  if (dlErr || !blob) return null;

  const ext = match.name.split(".").pop()?.toLowerCase();
  const mimeType =
    ext === "pdf"
      ? "application/pdf"
      : ext === "png"
        ? "image/png"
        : ext === "webp"
          ? "image/webp"
          : "image/jpeg";

  return {
    data: Buffer.from(await blob.arrayBuffer()),
    mimeType,
    filename: match.name,
  };
}
