"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useLedger } from "@/components/providers/LedgerProvider";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { buildLedgerReportHtml } from "@/lib/export-report";
import { getExportDateStamp } from "@/lib/export-csv";
import type { LedgerBootstrapState } from "@/lib/ledger-repository";

function triggerDownload(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read invoice image."));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read invoice image."));
    reader.readAsDataURL(blob);
  });
}

async function collectAttachmentImages(
  state: LedgerBootstrapState
): Promise<Record<string, string>> {
  const attachments = state.verifiedRecords.flatMap(
    (record) => record.attachments ?? []
  );
  const unique = [...new Map(attachments.map((attachment) => [attachment.id, attachment])).values()];
  const totalBytes = unique.reduce((sum, attachment) => sum + attachment.sizeBytes, 0);

  // Keep the PDF render responsive; filenames and references remain in the
  // report if the full set of invoice images would be too large to embed.
  if (unique.length > 24 || totalBytes > 30 * 1024 * 1024) return {};

  const entries = await Promise.all(
    unique.map(async (attachment) => {
      try {
        const response = await fetch(
          new URL(attachment.previewUrl, window.location.origin)
        );
        if (!response.ok) return null;
        const blob = await response.blob();
        if (!/^image\/(jpeg|png|webp)$/.test(blob.type)) return null;
        return [attachment.id, await readAsDataUrl(blob)] as const;
      } catch {
        return null;
      }
    })
  );

  return Object.fromEntries(entries.filter((entry) => entry !== null));
}

export function ExportSettingsSection() {
  const { verifiedRecords, auditEventsNewestFirst, settings } = useLedger();
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  const [exportError, setExportError] = useState("");

  const stateForExport: LedgerBootstrapState = {
    verifiedRecords: [...verifiedRecords],
    stagedRecords: [],
    recalculationPending: false,
    pendingFromDate: null,
    pendingEditedIds: [],
    auditEvents: [...auditEventsNewestFirst],
    settings,
  };
  const transactionCount = verifiedRecords.filter(
    (record) => !record.deletedAt
  ).length;

  function exportCsv() {
    setExportMessage("");
    setExportError("");
    triggerDownload("/api/exports/transactions");
    triggerDownload("/api/exports/audit");
  }

  async function exportPdf() {
    setIsExportingPdf(true);
    setExportMessage("");
    setExportError("");

    const nativeWindow = window.supplierLedger;
    const printWindow = nativeWindow ? null : window.open("", "_blank");
    if (!nativeWindow && !printWindow) {
      setExportError("Allow pop-ups to open the printable report.");
      setIsExportingPdf(false);
      return;
    }

    try {
      const images = await collectAttachmentImages(stateForExport);
      const html = buildLedgerReportHtml(stateForExport, images);
      const filename = `SupplierLedger_Report_${getExportDateStamp()}.pdf`;

      if (nativeWindow) {
        const result = await nativeWindow.exportPdf(html, filename);
        setExportMessage(
          result.canceled ? "PDF export canceled." : "PDF report saved."
        );
      } else if (printWindow) {
        printWindow.addEventListener(
          "load",
          () => printWindow.print(),
          { once: true }
        );
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        printWindow.focus();
        setExportMessage("Printable report opened. Choose Save as PDF in the print dialog.");
      }
    } catch (error) {
      printWindow?.close();
      setExportError(
        error instanceof Error ? error.message : "Could not create the PDF report."
      );
    } finally {
      setIsExportingPdf(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Export Ledger Data</CardTitle>
            <CardDescription>
              Export readable transaction and audit reports with supplier details,
              INR amounts, and invoice references.
            </CardDescription>
          </div>
          <StatusBadge tone="settled">CSV and PDF Ready</StatusBadge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col justify-between rounded-md border border-token bg-surface-subtle p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                  <FileSpreadsheet
                    className="h-4 w-4 text-[#087F68] dark:text-[#2CB598]"
                    aria-hidden="true"
                  />
                  Excel compatible CSV
                </span>
                <StatusBadge tone="neutral">
                  {transactionCount} transactions · {auditEventsNewestFirst.length} audit events
                </StatusBadge>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Downloads separate transaction and audit history files with
                readable headings and complete values.
              </p>
            </div>
            <div className="mt-4">
              <Button type="button" size="sm" onClick={exportCsv}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export as CSV (Excel compatible)
              </Button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-md border border-token bg-surface-subtle p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                  <FileText
                    className="h-4 w-4 text-[#3157B7] dark:text-[#96B4F8]"
                    aria-hidden="true"
                  />
                  Printable business report
                </span>
                <StatusBadge tone="neutral">
                  A4 · Transactions · Audit · Invoices
                </StatusBadge>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                Creates one report with a financial summary, transaction register,
                audit history, and invoice images or references.
              </p>
            </div>
            <div className="mt-4">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void exportPdf()}
                disabled={isExportingPdf}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {isExportingPdf
                  ? "Preparing PDF…"
                  : "Export as PDF (Printable report)"}
              </Button>
            </div>
          </div>
        </div>

        {(exportMessage || exportError) && (
          <p
            className={`text-sm ${exportError ? "text-danger" : "text-ink-muted"}`}
            role={exportError ? "alert" : "status"}
          >
            {exportError || exportMessage}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
