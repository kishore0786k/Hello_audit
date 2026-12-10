export type TransactionType = "payment" | "billing" | "combined";

export type BalanceStatus = "payable" | "settled" | "advance";

export type AllowedAttachmentMimeType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "application/pdf";

export interface InvoiceAttachment {
  id: string;
  transactionId: string;
  filename: string;
  mimeType: AllowedAttachmentMimeType;
  sizeBytes: number;
  previewUrl: string; // Temporary in-memory browser object URL
  createdAt: string; // ISO 8601
}

export interface TransactionRecordInput {
  id: string;
  sequence: number;
  date: string; // ISO YYYY-MM-DD
  createdAt?: string; // ISO timestamp for chronological tie-breaking on same date
  description: string;
  invoiceReference?: string;
  billedPaise: number;
  paidPaise: number;
  attachments?: InvoiceAttachment[];
  deletedAt?: string | null;
}

export interface TransactionFilters {
  search: string;
  startDate: string;
  endDate: string;
  type: TransactionType | "all";
  status: BalanceStatus | "all";
}

export interface LedgerTransaction extends TransactionRecordInput {
  type: TransactionType;
  previousOutstandingPaise: number;
  resultingOutstandingPaise: number;
  resultingStatus: BalanceStatus;
}

export interface LedgerSummary {
  outstandingPayablePaise: number;
  outstandingStatus: BalanceStatus;
  totalBilledPaise: number;
  totalPaidPaise: number;
  transactionCount: number;
}

export interface SupplierProfile {
  name: string;
  code: string;
  category: string;
  currency: "INR";
  isMockProfile: boolean;
}

export interface NavigationItemConfig {
  label: string;
  href: string;
  iconName: "dashboard" | "transactions" | "history" | "settings";
  planned?: boolean;
}
