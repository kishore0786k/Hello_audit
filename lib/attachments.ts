import type {
  AllowedAttachmentMimeType,
  InvoiceAttachment,
} from "@/types/ledger";

/** Configurable attachment size limit (default: 10 MB per image). */
export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024;

export const ALLOWED_ATTACHMENT_MIME_TYPES: readonly AllowedAttachmentMimeType[] =
  ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export const ALLOWED_ATTACHMENT_ACCEPT =
  "image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf";

export function isAllowedAttachmentMimeType(
  mimeType: string
): mimeType is AllowedAttachmentMimeType {
  return (ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(
    mimeType
  );
}

export function validateAttachmentFile(
  file: { name: string; type: string; size: number },
  maxSizeBytes: number = MAX_ATTACHMENT_SIZE_BYTES
): string | null {
  if (!file || file.size <= 0) {
    return `File "${file?.name || "Unknown"}" is empty or invalid.`;
  }

  if (!isAllowedAttachmentMimeType(file.type)) {
    return `Unsupported format for "${file.name}". Only JPEG, PNG, WebP, and PDF files are allowed.`;
  }

  if (file.size > maxSizeBytes) {
    const maxMb = Math.round(maxSizeBytes / (1024 * 1024));
    return `"${file.name}" exceeds the ${maxMb} MB per-image limit.`;
  }

  return null;
}

export function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

let attachmentCounter = 0;

export function createPendingAttachment(
  file: File,
  transactionId: string = "pending"
): InvoiceAttachment {
  attachmentCounter += 1;
  return {
    id: `att-${Date.now()}-${attachmentCounter}`,
    transactionId,
    filename: file.name,
    mimeType: file.type as AllowedAttachmentMimeType,
    sizeBytes: file.size,
    previewUrl: URL.createObjectURL(file),
    createdAt: new Date().toISOString(),
  };
}
