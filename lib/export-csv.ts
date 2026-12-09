import { formatAuditTimestamp, getAuditEventLabel } from "@/lib/audit";
import {
  deriveTransactionType,
  formatINR,
  getBalanceStatusLabel,
  recalculateLedger,
} from "@/lib/finance";
import { formatDisplayDate, isValidISODate } from "@/lib/formatters";
import type { AuditEvent } from "@/types/audit";
import type {
  InvoiceAttachment,
  TransactionRecordInput,
} from "@/types/ledger";
import type { DateFormatOption } from "@/types/settings";
import type { LedgerBootstrapState } from "@/lib/ledger-repository";

export interface ExportAttachment {
  id: string;
  filename: string;
  reference: string;
}

export interface TransactionExportRow {
  sourceId: string;
  date: string;
  supplierName: string;
  supplierId: string;
  businessName: string;
  invoiceNumber: string;
  description: string;
  transactionType: string;
  paid: string;
  billed: string;
  resultingBalance: string;
  balanceStatus: string;
  inclusionStatus: string;
  attachments: ExportAttachment[];
}

export interface AuditExportRow {
  sequence: string;
  timestamp: string;
  supplierName: string;
  supplierId: string;
  businessName: string;
  eventType: string;
  affectedTransaction: string;
  transactionDate: string;
  description: string;
  invoiceNumber: string;
  changedField: string;
  previousValue: string;
  newValue: string;
  summaryNote: string;
  attachmentReference: string;
}

const EXCEL_DATE_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * Keep dates as compact, sortable text in Excel. A CSV cannot specify column
 * widths, and Excel otherwise imports dates as serial numbers that display as
 * ######## in its default narrow columns.
 */
function formatExcelCsvDate(value?: string | null): string | null {
  const date = value?.trim();
  if (!date || !isValidISODate(date)) return null;

  const [year, month, day] = date.split("-");
  const monthName = EXCEL_DATE_MONTHS[Number(month) - 1];
  return monthName ? `${year}${monthName}${day}` : null;
}

function optionalText(value?: string | null): string {
  return value == null || value.trim().length === 0 ? "—" : value;
}

export function getExportDateStamp(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Kolkata",
  }).formatToParts(date);
  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

function makeAttachmentExports(
  attachments: readonly InvoiceAttachment[] | undefined
): ExportAttachment[] {
  return (attachments ?? []).map((attachment) => ({
    id: attachment.id,
    filename: optionalText(attachment.filename),
    reference:
      optionalText(attachment.filename) === "—"
        ? "Invoice attachment"
        : `${attachment.filename} (invoice attachment)`,
  }));
}

function transactionTypeLabel(type: "payment" | "billing" | "combined") {
  switch (type) {
    case "payment":
      return "Payment";
    case "billing":
      return "Billing";
    case "combined":
      return "Combined";
  }
}

export function buildTransactionExportRows(
  state: LedgerBootstrapState
): TransactionExportRow[] {
  const dateFormat = state.settings.general.dateFormat;
  const supplierName = optionalText(state.settings.supplier.name);
  const supplierId = optionalText(state.settings.supplier.code);
  const businessName = optionalText(state.settings.business.businessName);
  const { transactionsNewestFirst } = recalculateLedger(state.verifiedRecords);

  const rows: TransactionExportRow[] = transactionsNewestFirst.map((tx) => ({
    sourceId: tx.id,
    date: formatDisplayDate(tx.date, dateFormat),
    supplierName,
    supplierId,
    businessName,
    invoiceNumber: optionalText(tx.invoiceReference),
    description: optionalText(tx.description),
    transactionType: transactionTypeLabel(tx.type),
    paid: formatINR(tx.paidPaise),
    billed: formatINR(tx.billedPaise),
    resultingBalance: formatINR(tx.resultingOutstandingPaise),
    balanceStatus: getBalanceStatusLabel(tx.resultingStatus),
    inclusionStatus: "Included",
    attachments: makeAttachmentExports(tx.attachments),
  }));

  const referenceOnly = state.verifiedRecords
    .filter(
      (record) =>
        !record.deletedAt && record.inclusionStatus === "excluded_reference"
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const record of referenceOnly) {
    rows.push(
      makeReferenceOnlyRow(
        record,
        supplierName,
        supplierId,
        businessName,
        dateFormat
      )
    );
  }

  return rows;
}

function makeReferenceOnlyRow(
  record: TransactionRecordInput,
  supplierName: string,
  supplierId: string,
  businessName: string,
  dateFormat: DateFormatOption
): TransactionExportRow {
  return {
    sourceId: record.id,
    date: formatDisplayDate(record.date, dateFormat),
    supplierName,
    supplierId,
    businessName,
    invoiceNumber: optionalText(record.invoiceReference),
    description: optionalText(record.description),
    transactionType: transactionTypeLabel(
      deriveTransactionType(record.billedPaise, record.paidPaise)
    ),
    paid: formatINR(record.paidPaise),
    billed: formatINR(record.billedPaise),
    resultingBalance: "—",
    balanceStatus: "—",
    inclusionStatus: "Excluded",
    attachments: makeAttachmentExports(record.attachments),
  };
}

function formatAuditValue(
  field: string,
  value: string | null | undefined,
  dateFormat: DateFormatOption
): string {
  if (value == null || value.trim().length === 0) return "—";

  if (
    /^(transaction )?date$/i.test(field.trim()) &&
    isValidISODate(value.trim())
  ) {
    return formatDisplayDate(value.trim(), dateFormat);
  }

  if (/^(paid amount|billed amount|resulting balance)$/i.test(field.trim())) {
    if (/^-?₹/.test(value)) return value;
    if (/^-?\d+$/.test(value)) {
      const paise = Number(value);
      if (Number.isSafeInteger(paise)) return formatINR(paise);
    }
  }

  // Older audit data may include serialized values. Keep the report readable
  // without leaking an implementation detail into the spreadsheet.
  if (/^[\[{]/.test(value.trim())) {
    try {
      JSON.parse(value);
      return "Details recorded";
    } catch {
      // A description beginning with a bracket is still valid user text.
    }
  }

  return value;
}

function makeAffectedTransactionLabel(
  date: string,
  invoiceNumber: string,
  description: string
): string {
  const parts = [
    date,
    invoiceNumber === "—" ? "" : `Invoice ${invoiceNumber}`,
    description === "—" ? "" : description,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function makeAuditRow(
  event: AuditEvent,
  state: LedgerBootstrapState,
  dateFormat: DateFormatOption,
  field: string,
  previousValue: string,
  newValue: string
): AuditExportRow {
  const relatedTransaction = state.verifiedRecords.find(
    (record) => record.id === event.transactionId
  );
  const transactionDate = relatedTransaction
    ? formatDisplayDate(relatedTransaction.date, dateFormat)
    : "—";
  const invoiceNumber = optionalText(event.invoiceReference);
  const description = optionalText(event.transactionDescription);
  const fieldLabels: Record<string, string> = {
    date: "Transaction Date",
    description: "Description",
    invoiceReference: "Invoice Number",
    invoice_reference: "Invoice Number",
    paidPaise: "Paid Amount",
    billedPaise: "Billed Amount",
  };
  const normalizedField = field.trim();
  const readableField =
    normalizedField.length === 0
      ? "—"
      : (fieldLabels[normalizedField] ?? normalizedField);
  const attachmentFilename = optionalText(event.attachmentFilename);

  return {
    sequence: String(event.sequence),
    timestamp: formatAuditTimestamp(event.timestamp),
    supplierName: optionalText(state.settings.supplier.name),
    supplierId: optionalText(state.settings.supplier.code),
    businessName: optionalText(state.settings.business.businessName),
    eventType: getAuditEventLabel(event.eventType),
    affectedTransaction: makeAffectedTransactionLabel(
      transactionDate,
      invoiceNumber,
      description
    ),
    transactionDate,
    description,
    invoiceNumber,
    changedField: readableField,
    previousValue,
    newValue,
    summaryNote: optionalText(event.summaryNote),
    attachmentReference:
      attachmentFilename === "—"
        ? "—"
        : `${attachmentFilename} (invoice attachment)`,
  };
}

export function buildAuditExportRows(
  state: LedgerBootstrapState
): AuditExportRow[] {
  const dateFormat = state.settings.general.dateFormat;
  const rows: AuditExportRow[] = [];

  for (const event of state.auditEvents) {
    if (event.changes.length === 0) {
      rows.push(makeAuditRow(event, state, dateFormat, "", "—", "—"));
      continue;
    }

    for (const change of event.changes) {
      rows.push(
        makeAuditRow(
          event,
          state,
          dateFormat,
          change.field,
          formatAuditValue(change.field, change.previousValue, dateFormat),
          formatAuditValue(change.field, change.newValue, dateFormat)
        )
      );
    }
  }

  return rows;
}

function escapeCsvCell(value: string): string {
  const safe = /^(?:[\t\r\n ]*[=+@]|[\t\r\n ]*-(?!₹?\d))/.test(value)
    ? `'${value}`
    : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toCsvRow(cells: readonly string[]): string {
  return cells.map(escapeCsvCell).join(",");
}

export function buildTransactionsCsv(state: LedgerBootstrapState): string {
  const dateByTransactionId = new Map(
    state.verifiedRecords.map((record) => [record.id, record.date])
  );
  const header = toCsvRow([
    "Date (YYYYMMMDD)",
    "Supplier Name",
    "Supplier ID",
    "Business Name",
    "Invoice Number",
    "Description",
    "Transaction Type",
    "Paid Amount (INR)",
    "Billed Amount (INR)",
    "Resulting Balance (INR)",
    "Balance Status",
    "Inclusion Status",
    "Attachments",
  ]);
  const rows = [header];

  for (const row of buildTransactionExportRows(state)) {
    rows.push(
      toCsvRow([
        formatExcelCsvDate(dateByTransactionId.get(row.sourceId)) ?? row.date,
        row.supplierName,
        row.supplierId,
        row.businessName,
        row.invoiceNumber,
        row.description,
        row.transactionType,
        row.paid,
        row.billed,
        row.resultingBalance,
        row.balanceStatus,
        row.inclusionStatus,
        row.attachments.map((attachment) => attachment.reference).join("; ") ||
          "—",
      ])
    );
  }

  // UTF-8 BOM ensures Excel opens the INR symbol and em dash correctly.
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}

export function buildAuditHistoryCsv(state: LedgerBootstrapState): string {
  const eventBySequence = new Map(
    state.auditEvents.map((event) => [String(event.sequence), event])
  );
  const transactionDateById = new Map(
    state.verifiedRecords.map((record) => [record.id, record.date])
  );
  const changeIndexBySequence = new Map<string, number>();
  const header = toCsvRow([
    "Sequence",
    "Timestamp (IST)",
    "Supplier Name",
    "Supplier ID",
    "Business Name",
    "Event Type",
    "Affected Transaction",
    "Transaction Date (YYYYMMMDD)",
    "Description",
    "Invoice Number",
    "Changed Field",
    "Previous Value",
    "New Value",
    "Summary Note",
    "Attachment Reference",
  ]);
  const rows = [header];

  for (const row of buildAuditExportRows(state)) {
    const event = eventBySequence.get(row.sequence);
    let previousValue = row.previousValue;
    let newValue = row.newValue;

    if (event && event.changes.length > 0) {
      const changeIndex = changeIndexBySequence.get(row.sequence) ?? 0;
      const change = event.changes[changeIndex];
      changeIndexBySequence.set(row.sequence, changeIndex + 1);

      if (change && /^(transaction )?date$/i.test(change.field.trim())) {
        previousValue =
          formatExcelCsvDate(change.previousValue) ?? previousValue;
        newValue = formatExcelCsvDate(change.newValue) ?? newValue;
      }
    }

    rows.push(
      toCsvRow([
        row.sequence,
        row.timestamp,
        row.supplierName,
        row.supplierId,
        row.businessName,
        row.eventType,
        row.affectedTransaction,
        formatExcelCsvDate(
          event ? transactionDateById.get(event.transactionId) : null
        ) ?? row.transactionDate,
        row.description,
        row.invoiceNumber,
        row.changedField,
        previousValue,
        newValue,
        row.summaryNote,
        row.attachmentReference,
      ])
    );
  }

  return `\uFEFF${rows.join("\r\n")}\r\n`;
}
