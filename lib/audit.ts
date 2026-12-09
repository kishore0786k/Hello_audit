import type { BadgeTone } from "@/components/ui/StatusBadge";
import { formatINR } from "@/lib/finance";
import {
  formatDescription,
  formatDisplayDate,
  formatInvoiceReference,
} from "@/lib/formatters";
import type {
  AuditEvent,
  AuditEventType,
  AuditFieldChange,
  AuditFilters,
} from "@/types/audit";
import type { TransactionRecordInput } from "@/types/ledger";

export const AUDIT_EVENT_TYPE_OPTIONS: {
  value: AuditEventType;
  label: string;
}[] = [
  { value: "transaction_created", label: "Transaction created" },
  { value: "transaction_updated", label: "Transaction updated" },
  { value: "transaction_deleted", label: "Transaction deleted" },
  { value: "transaction_restored", label: "Transaction restored" },
  {
    value: "transaction_included_in_balance",
    label: "Included in financial balance",
  },
  {
    value: "transaction_restored_reference_only",
    label: "Restored for reference only",
  },
  {
    value: "balance_recalculation_completed",
    label: "Balance recalculation completed",
  },
  {
    value: "invoice_attachment_added",
    label: "Invoice attachment added",
  },
  {
    value: "invoice_attachment_removed",
    label: "Invoice attachment removed",
  },
];

export function getAuditEventLabel(eventType: AuditEventType): string {
  const match = AUDIT_EVENT_TYPE_OPTIONS.find((opt) => opt.value === eventType);
  return match ? match.label : eventType;
}

export function getAuditEventTone(eventType: AuditEventType): BadgeTone {
  switch (eventType) {
    case "transaction_created":
    case "transaction_included_in_balance":
    case "balance_recalculation_completed":
    case "invoice_attachment_added":
      return "settled";
    case "transaction_updated":
    case "transaction_restored":
      return "advance";
    case "transaction_deleted":
    case "invoice_attachment_removed":
      return "payable";
    case "transaction_restored_reference_only":
      return "neutral";
  }
}

/**
 * Compares two transaction snapshots and returns ONLY the fields that actually changed.
 */
export function buildTransactionFieldChanges(
  previous: Pick<
    TransactionRecordInput,
    "date" | "description" | "invoiceReference" | "paidPaise" | "billedPaise"
  >,
  next: Pick<
    TransactionRecordInput,
    "date" | "description" | "invoiceReference" | "paidPaise" | "billedPaise"
  >
): AuditFieldChange[] {
  const changes: AuditFieldChange[] = [];

  if (previous.date !== next.date) {
    changes.push({
      field: "Transaction Date",
      previousValue: formatDisplayDate(previous.date),
      newValue: formatDisplayDate(next.date),
    });
  }

  const prevDesc = formatDescription(previous.description);
  const nextDesc = formatDescription(next.description);
  if (prevDesc !== nextDesc) {
    changes.push({
      field: "Description",
      previousValue: prevDesc,
      newValue: nextDesc,
    });
  }

  const prevRef = formatInvoiceReference(previous.invoiceReference);
  const nextRef = formatInvoiceReference(next.invoiceReference);
  if (prevRef !== nextRef) {
    changes.push({
      field: "Invoice Reference",
      previousValue: prevRef,
      newValue: nextRef,
    });
  }

  if (previous.paidPaise !== next.paidPaise) {
    changes.push({
      field: "Paid Amount",
      previousValue: formatINR(previous.paidPaise),
      newValue: formatINR(next.paidPaise),
    });
  }

  if (previous.billedPaise !== next.billedPaise) {
    changes.push({
      field: "Billed Amount",
      previousValue: formatINR(previous.billedPaise),
      newValue: formatINR(next.billedPaise),
    });
  }

  return changes;
}

export function sortAuditEventsNewestFirst(
  events: readonly AuditEvent[]
): AuditEvent[] {
  return [...events].sort((a, b) => {
    const timeCompare = b.timestamp.localeCompare(a.timestamp);
    if (timeCompare !== 0) return timeCompare;
    return b.sequence - a.sequence;
  });
}

export function filterAuditEvents(
  events: readonly AuditEvent[],
  filters: AuditFilters
): AuditEvent[] {
  if (
    filters.startDate &&
    filters.endDate &&
    filters.startDate > filters.endDate
  ) {
    return [];
  }

  const query = filters.search.trim().toLowerCase();

  return events.filter((event) => {
    if (query.length > 0) {
      const descMatch = event.transactionDescription
        .toLowerCase()
        .includes(query);
      const refMatch = (event.invoiceReference ?? "")
        .toLowerCase()
        .includes(query);
      const idMatch = event.transactionId.toLowerCase().includes(query);
      const fileMatch = (event.attachmentFilename ?? "")
        .toLowerCase()
        .includes(query);
      if (!descMatch && !refMatch && !idMatch && !fileMatch) {
        return false;
      }
    }

    if (filters.eventType !== "all" && event.eventType !== filters.eventType) {
      return false;
    }

    const eventDate = event.timestamp.slice(0, 10);
    if (filters.startDate && eventDate < filters.startDate) {
      return false;
    }

    if (filters.endDate && eventDate > filters.endDate) {
      return false;
    }

    return true;
  });
}

export function formatAuditTimestamp(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}
