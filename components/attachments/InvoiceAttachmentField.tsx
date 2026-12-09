"use client";

import { useId, useState, type ChangeEvent } from "react";
import { AlertCircle, Eye, Paperclip, Upload, X } from "lucide-react";
import { AttachmentViewerModal } from "@/components/attachments/AttachmentViewerModal";
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  formatFileSize,
  MAX_ATTACHMENT_SIZE_BYTES,
  validateAttachmentFile,
} from "@/lib/attachments";
import type { InvoiceAttachment } from "@/types/ledger";

interface InvoiceAttachmentFieldProps {
  attachments: readonly InvoiceAttachment[];
  transactionId?: string;
  transactionDescription?: string;
  invoiceReference?: string;
  disabled?: boolean;
  onChange: (next: InvoiceAttachment[]) => void;
}

export function InvoiceAttachmentField({
  attachments,
  transactionId = "pending",
  transactionDescription = "Draft transaction",
  invoiceReference,
  disabled = false,
  onChange,
}: InvoiceAttachmentFieldProps) {
  const fileInputId = useId();
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [previewTargetId, setPreviewTargetId] = useState<string | null>(null);

  const maxMb = Math.round(MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024));

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    event.target.value = "";

    const nextErrors: string[] = [];
    const added: InvoiceAttachment[] = [];

    for (const file of files) {
      const error = validateAttachmentFile(file);
      if (error) {
        nextErrors.push(error);
        continue;
      }

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("transactionId", transactionId);
        const res = await fetch("/api/attachments", {
          method: "POST",
          body: formData,
        });
        const data = (await res.json().catch(() => null)) as {
          attachment?: InvoiceAttachment;
          error?: string;
        } | null;
        if (!res.ok || !data?.attachment) {
          nextErrors.push(data?.error ?? `Failed to upload "${file.name}".`);
          continue;
        }
        added.push(data.attachment);
      } catch (error) {
        nextErrors.push(
          error instanceof Error
            ? `Failed to upload "${file.name}": ${error.message}`
            : `Failed to upload "${file.name}".`
        );
      }
    }

    setValidationErrors(nextErrors);

    if (added.length > 0) {
      onChange([...attachments, ...added]);
    }
  }

  function handleRemove(id: string) {
    setValidationErrors([]);
    onChange(attachments.filter((att) => att.id !== id));
  }

  return (
    <div className="space-y-2.5 rounded-md border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-900/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-200">
            <Paperclip
              className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            Supplier Invoice Attachments
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Optional • JPEG, PNG, WebP up to {maxMb} MB per image (stored locally)
          </p>
        </div>

        <input
          id={fileInputId}
          type="file"
          multiple
          accept={ALLOWED_ATTACHMENT_ACCEPT}
          disabled={disabled}
          onChange={handleFileChange}
          aria-label="Upload supplier invoice images"
          className="sr-only"
        />
        <label
          htmlFor={fileInputId}
          aria-disabled={disabled}
          className={`inline-flex h-8 shrink-0 select-none items-center justify-center gap-2 rounded-md border border-token bg-surface px-3 text-xs font-medium text-ink transition-colors focus-within:outline-none focus-within:ring-2 focus-within:ring-sapphire ${disabled ? "pointer-events-none cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-surface-subtle"}`}
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Attach Image{attachments.length > 0 ? "s" : ""}
        </label>
      </div>

      {validationErrors.length > 0 ? (
        <div
          role="alert"
          className="space-y-1 rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-300"
        >
          {validationErrors.map((err) => (
            <p key={err} className="flex items-start gap-1.5">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{err}</span>
            </p>
          ))}
        </div>
      ) : null}

      {attachments.length > 0 ? (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {attachments.map((att) => (
            <li
              key={att.id}
              className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-800"
            >
              <button
                type="button"
                onClick={() => setPreviewTargetId(att.id)}
                aria-label={`Preview ${att.filename}`}
                title="Open larger preview"
                className="group relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded border border-slate-200 bg-slate-100 dark:border-slate-600 dark:bg-slate-900"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={att.previewUrl}
                  alt={att.filename}
                  className="h-full w-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-slate-900/40 text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <p
                  title={att.filename}
                  className="truncate text-xs font-medium text-slate-800 dark:text-slate-100"
                >
                  {att.filename}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatFileSize(att.sizeBytes)}
                </p>
              </div>

              <button
                type="button"
                disabled={disabled}
                onClick={() => handleRemove(att.id)}
                aria-label={`Remove ${att.filename}`}
                title="Remove attachment"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {previewTargetId ? (
        <AttachmentViewerModal
          key={previewTargetId}
          open={Boolean(previewTargetId)}
          transactionDescription={transactionDescription}
          invoiceReference={invoiceReference}
          attachments={attachments}
          initialAttachmentId={previewTargetId}
          onClose={() => setPreviewTargetId(null)}
        />
      ) : null}
    </div>
  );
}
