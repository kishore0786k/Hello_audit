export type AuditEventType =
  | "transaction_created"
  | "transaction_updated"
  | "transaction_deleted"
  | "transaction_restored"
  | "transaction_included_in_balance"
  | "transaction_restored_reference_only"
  | "balance_recalculation_completed"
  | "invoice_attachment_added"
  | "invoice_attachment_removed";

export interface AuditFieldChange {
  field: string;
  previousValue: string;
  newValue: string;
}

export interface AuditEvent {
  id: string;
  sequence: number;
  transactionId: string;
  eventType: AuditEventType;
  timestamp: string; // ISO 8601
  transactionDescription: string;
  invoiceReference?: string;
  attachmentId?: string;
  attachmentFilename?: string;
  changes: AuditFieldChange[];
  summaryNote?: string;
  isSample?: boolean;
}

export interface AuditFilters {
  search: string;
  eventType: AuditEventType | "all";
  startDate: string;
  endDate: string;
}
