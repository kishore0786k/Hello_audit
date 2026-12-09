import {
  buildAuditExportRows,
  buildTransactionExportRows,
  type ExportAttachment,
} from "@/lib/export-csv";
import { formatINR, getBalanceStatusLabel, recalculateLedger } from "@/lib/finance";
import { formatDisplayDate } from "@/lib/formatters";
import type { LedgerBootstrapState } from "@/lib/ledger-repository";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function textCell(value: string, className = ""): string {
  return `<td${className ? ` class="${className}"` : ""}>${escapeHtml(value)}</td>`;
}

function makeTransactionRow(
  row: ReturnType<typeof buildTransactionExportRows>[number]
): string {
  const attachmentText = row.attachments
    .map((attachment) => attachment.reference)
    .join("; ");
  return `<tr>${textCell(row.date)}${textCell(row.invoiceNumber)}${textCell(row.description, "description")}${textCell(row.paid, "amount")}${textCell(row.billed, "amount")}${textCell(row.resultingBalance, "amount")}${textCell(attachmentText || "—")}</tr>`;
}

function makeAuditRow(
  row: ReturnType<typeof buildAuditExportRows>[number]
): string {
  return `<tr>${textCell(row.timestamp)}${textCell(row.eventType)}${textCell(row.affectedTransaction)}${textCell(row.changedField)}${textCell(row.previousValue)}${textCell(row.newValue)}${textCell(row.summaryNote)}</tr>`;
}

function allAttachments(
  state: LedgerBootstrapState
): Array<{
  date: string;
  invoiceNumber: string;
  attachment: ExportAttachment;
}> {
  return buildTransactionExportRows(state).flatMap((row) =>
    row.attachments.map((attachment) => ({
      date: row.date,
      invoiceNumber: row.invoiceNumber,
      attachment,
    }))
  );
}

function makeAttachmentSection(
  state: LedgerBootstrapState,
  imageDataUrls: Readonly<Record<string, string>>
): string {
  const attachments = allAttachments(state);
  if (attachments.length === 0) {
    return `<p class="empty">No invoice attachments are recorded.</p>`;
  }

  return `<div class="attachments">${attachments
    .map(({ date, invoiceNumber, attachment }) => {
      const label = [
        date,
        invoiceNumber === "—" ? "" : `Invoice ${invoiceNumber}`,
        attachment.filename,
      ]
        .filter(Boolean)
        .join(" · ");
      const imageDataUrl = imageDataUrls[attachment.id];
      if (!imageDataUrl || !/^data:image\/(?:jpeg|png|webp);base64,/i.test(imageDataUrl)) {
        return `<figure class="attachment reference"><figcaption>${escapeHtml(label)}</figcaption><p>Invoice image reference: ${escapeHtml(attachment.reference)}</p></figure>`;
      }

      return `<figure class="attachment"><figcaption>${escapeHtml(label)}</figcaption><img src="${escapeHtml(imageDataUrl)}" alt="${escapeHtml(label)}"><p>${escapeHtml(attachment.reference)}</p></figure>`;
    })
    .join("")}</div>`;
}

function reportDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function reportPeriod(state: LedgerBootstrapState): string {
  const dates = state.verifiedRecords
    .filter((record) => !record.deletedAt)
    .map((record) => record.date)
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort();
  if (dates.length === 0) return "—";
  const dateFormat = state.settings.general.dateFormat;
  const start = formatDisplayDate(dates[0], dateFormat);
  const end = formatDisplayDate(dates[dates.length - 1], dateFormat);
  return start === end ? start : `${start} – ${end}`;
}

export function buildLedgerReportHtml(
  state: LedgerBootstrapState,
  imageDataUrls: Readonly<Record<string, string>> = {},
  generatedAt = new Date()
): string {
  const { summary } = recalculateLedger(state.verifiedRecords);
  const transactions = buildTransactionExportRows(state);
  const auditRows = buildAuditExportRows(state);
  const supplierName = state.settings.supplier.name.trim() || "—";
  const supplierId = state.settings.supplier.code.trim() || "—";
  const businessName = state.settings.business.businessName.trim() || "—";
  const transactionBody = transactions.map(makeTransactionRow).join("");
  const auditBody = auditRows.map(makeAuditRow).join("");
  const emptyTransactionRow = `<tr><td colspan="7" class="empty">No transactions are recorded.</td></tr>`;
  const emptyAuditRow = `<tr><td colspan="7" class="empty">No audit history is recorded.</td></tr>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Supplier Ledger Report</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 13mm 13mm 17mm;
      @bottom-right {
        content: "Page " counter(page);
        color: #64748b;
        font: 8pt Arial, sans-serif;
      }
    }
    * { box-sizing: border-box; }
    html, body { color: #172033; font-family: Arial, Helvetica, sans-serif; font-size: 9pt; }
    body { margin: 0; }
    h1, h2, p { margin-top: 0; }
    h1 { margin-bottom: 3mm; font-size: 25pt; letter-spacing: -0.5pt; }
    h2 { margin: 0 0 4mm; font-size: 14pt; color: #173c64; }
    .header { border-bottom: 2px solid #1d4f7a; margin-bottom: 7mm; padding-bottom: 5mm; }
    .eyebrow { color: #1d4f7a; font-weight: 700; font-size: 9pt; text-transform: uppercase; letter-spacing: 1.5pt; }
    .subtitle { color: #516176; margin: 0; font-size: 10pt; }
    .details { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; margin-top: 5mm; }
    .detail { border-left: 2px solid #d7e3ef; padding-left: 3mm; min-width: 0; }
    .detail-label { display: block; margin-bottom: 1mm; color: #64748b; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .5pt; }
    .detail-value { display: block; font-weight: 700; overflow-wrap: anywhere; white-space: pre-wrap; }
    section { margin: 0 0 8mm; break-inside: auto; }
    .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; }
    .summary-card { border: 1px solid #d8e1ea; border-radius: 2mm; padding: 4mm; break-inside: avoid; }
    .summary-card span { display: block; color: #64748b; font-size: 8pt; margin-bottom: 2mm; }
    .summary-card strong { font-size: 14pt; overflow-wrap: anywhere; }
    table { width: 100%; table-layout: fixed; border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th, td { border: 1px solid #d8e1ea; padding: 2.1mm 1.8mm; text-align: left; vertical-align: top; overflow-wrap: anywhere; white-space: pre-wrap; }
    th { background: #edf3f8; color: #173c64; font-size: 7.5pt; font-weight: 700; }
    td { font-size: 7.5pt; line-height: 1.35; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .amount { text-align: right; white-space: normal; }
    .description { min-width: 0; }
    .empty { color: #64748b; text-align: center; padding: 6mm; }
    .attachments { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5mm; }
    .attachment { margin: 0; padding: 3mm; border: 1px solid #d8e1ea; border-radius: 2mm; break-inside: avoid; }
    .attachment figcaption { color: #173c64; font-size: 8pt; font-weight: 700; margin-bottom: 2mm; overflow-wrap: anywhere; }
    .attachment img { display: block; width: 100%; height: auto; max-height: 90mm; object-fit: contain; }
    .attachment p { margin: 2mm 0 0; color: #516176; font-size: 7.5pt; overflow-wrap: anywhere; }
    .reference { min-height: 18mm; }
    .fine-print { margin-top: 3mm; color: #64748b; font-size: 7.5pt; }
  </style>
</head>
<body>
  <header class="header">
    <span class="eyebrow">Supplier Ledger</span>
    <h1>Supplier Ledger Report</h1>
    <p class="subtitle">Business transaction register and audit history</p>
    <div class="details">
      <div class="detail"><span class="detail-label">Supplier Name</span><span class="detail-value">${escapeHtml(supplierName)}</span></div>
      <div class="detail"><span class="detail-label">Supplier ID</span><span class="detail-value">${escapeHtml(supplierId)}</span></div>
      <div class="detail"><span class="detail-label">Business Name</span><span class="detail-value">${escapeHtml(businessName)}</span></div>
      <div class="detail"><span class="detail-label">Report Generated</span><span class="detail-value">${escapeHtml(reportDateTime(generatedAt))}</span></div>
      <div class="detail"><span class="detail-label">Reporting Period</span><span class="detail-value">${escapeHtml(reportPeriod(state))}</span></div>
    </div>
  </header>

  <section>
    <h2>Financial Summary</h2>
    <div class="summary">
      <div class="summary-card"><span>Total Paid</span><strong>${escapeHtml(formatINR(summary.totalPaidPaise))}</strong></div>
      <div class="summary-card"><span>Total Billed</span><strong>${escapeHtml(formatINR(summary.totalBilledPaise))}</strong></div>
      <div class="summary-card"><span>Current Supplier Credit Balance</span><strong>${escapeHtml(formatINR(summary.outstandingPayablePaise))}</strong></div>
      <div class="summary-card"><span>Balance Status</span><strong>${escapeHtml(getBalanceStatusLabel(summary.outstandingStatus))}</strong></div>
    </div>
  </section>

  <section>
    <h2>Transaction Register</h2>
    <table>
      <colgroup><col style="width:10%"><col style="width:10%"><col style="width:32%"><col style="width:10%"><col style="width:10%"><col style="width:12%"><col style="width:16%"></colgroup>
      <thead><tr><th>Date</th><th>Invoice Number</th><th>Description</th><th>Paid</th><th>Billed</th><th>Resulting Balance</th><th>Attachments</th></tr></thead>
      <tbody>${transactionBody || emptyTransactionRow}</tbody>
    </table>
  </section>

  <section>
    <h2>Audit History</h2>
    <table>
      <colgroup><col style="width:12%"><col style="width:13%"><col style="width:23%"><col style="width:12%"><col style="width:12%"><col style="width:12%"><col style="width:16%"></colgroup>
      <thead><tr><th>Timestamp</th><th>Event Type</th><th>Affected Transaction</th><th>Changed Field</th><th>Previous Value</th><th>New Value</th><th>Summary Note</th></tr></thead>
      <tbody>${auditBody || emptyAuditRow}</tbody>
    </table>
    <p class="fine-print">Audit timestamps are shown in India Standard Time (IST).</p>
  </section>

  <section>
    <h2>Invoice Attachments</h2>
    ${makeAttachmentSection(state, imageDataUrls)}
  </section>
</body>
</html>`;
}
