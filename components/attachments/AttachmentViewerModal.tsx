"use client";

import { useState } from "react";
import { Paperclip } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatFileSize } from "@/lib/attachments";
import { formatAuditTimestamp } from "@/lib/audit";
import { formatInvoiceReference } from "@/lib/formatters";
import type { InvoiceAttachment } from "@/types/ledger";

interface AttachmentViewerModalProps {
  open: boolean;
  transactionDescription: string;
  invoiceReference?: string;
  attachments: readonly InvoiceAttachment[];
  initialAttachmentId?: string | null;
  onClose: () => void;
}

export function AttachmentViewerModal({
  open,
  transactionDescription,
  invoiceReference,
  attachments,
  initialAttachmentId,
  onClose,
}: AttachmentViewerModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    initialAttachmentId ?? attachments[0]?.id ?? null
  );

  if (!open || attachments.length === 0) return null;

  const activeAttachment =
    attachments.find((att) => att.id === selectedId) ?? attachments[0];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Supplier Invoice Attachments"
      description={`${transactionDescription} • Invoice Ref: ${formatInvoiceReference(invoiceReference)}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Main preview */}
        <div className="flex min-h-[240px] items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-3 dark:border-slate-700 dark:bg-slate-900">
          {/* Native img is required for browser blob: object URLs */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeAttachment.previewUrl}
            alt={`Invoice attachment ${activeAttachment.filename}`}
            className="max-h-[55vh] w-auto rounded object-contain"
          />
        </div>

        {/* Metadata strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900/60">
          <div className="flex min-w-0 items-center gap-2">
            <Paperclip
              className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
              {activeAttachment.filename}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400">
            <span>{activeAttachment.mimeType}</span>
            <span>{formatFileSize(activeAttachment.sizeBytes)}</span>
            <span>{formatAuditTimestamp(activeAttachment.createdAt)}</span>
          </div>
        </div>

        {/* Thumbnail switcher for multiple attachments */}
        {attachments.length > 1 ? (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Attached images ({attachments.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => {
                const isSelected = att.id === activeAttachment.id;
                return (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => setSelectedId(att.id)}
                    aria-label={`Preview ${att.filename}`}
                    className={`cursor-pointer overflow-hidden rounded-md border p-1 transition-colors ${
                      isSelected
                        ? "border-slate-900 bg-slate-100 ring-1 ring-slate-900 dark:border-slate-100 dark:bg-slate-700 dark:ring-slate-100"
                        : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-500"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={att.previewUrl}
                      alt={att.filename}
                      className="h-12 w-12 rounded object-cover"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Temporary in-memory preview only — uploaded images are not persisted
          and will be lost on browser reload.
        </p>
      </div>
    </Modal>
  );
}
