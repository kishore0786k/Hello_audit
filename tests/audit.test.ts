import { describe, expect, it } from "vitest";
import {
  buildTransactionFieldChanges,
  filterAuditEvents,
  sortAuditEventsNewestFirst,
} from "@/lib/audit";
import { formatDescription } from "@/lib/formatters";
import type { AuditEvent } from "@/types/audit";

describe("Field-level audit changes", () => {
  it("normalizes optional description with — and records only changed fields", () => {
    expect(formatDescription("")).toBe("—");
    expect(formatDescription("   ")).toBe("—");
    expect(formatDescription("  Copper batch  ")).toBe("Copper batch");

    const emptyDescNoChange = buildTransactionFieldChanges(
      {
        date: "2026-11-10",
        description: "",
        invoiceReference: undefined,
        paidPaise: 50_000,
        billedPaise: 0,
      },
      {
        date: "2026-11-10",
        description: "   ",
        invoiceReference: undefined,
        paidPaise: 50_000,
        billedPaise: 0,
      }
    );
    expect(emptyDescNoChange).toEqual([]);

    const noChanges = buildTransactionFieldChanges(
      {
        date: "2026-11-10",
        description: "Copper batch",
        invoiceReference: "   ",
        paidPaise: 50_000,
        billedPaise: 0,
      },
      {
        date: "2026-11-10",
        description: "  Copper batch  ",
        invoiceReference: undefined,
        paidPaise: 50_000,
        billedPaise: 0,
      }
    );
    expect(noChanges).toEqual([]);

    const changes = buildTransactionFieldChanges(
      {
        date: "2026-11-10",
        description: "Copper batch",
        invoiceReference: undefined,
        paidPaise: 50_000,
        billedPaise: 0,
      },
      {
        date: "2026-11-12",
        description: "Copper & brass batch",
        invoiceReference: "INV-9001",
        paidPaise: 75_000,
        billedPaise: 100_000,
      }
    );

    expect(changes).toEqual([
      {
        field: "Transaction Date",
        previousValue: "10 Nov 2026",
        newValue: "12 Nov 2026",
      },
      {
        field: "Description",
        previousValue: "Copper batch",
        newValue: "Copper & brass batch",
      },
      {
        field: "Invoice Reference",
        previousValue: "—",
        newValue: "INV-9001",
      },
      {
        field: "Paid Amount",
        previousValue: "₹500.00",
        newValue: "₹750.00",
      },
      {
        field: "Billed Amount",
        previousValue: "₹0.00",
        newValue: "₹1,000.00",
      },
    ]);
  });
});

describe("Audit event ordering and filtering", () => {
  const events: AuditEvent[] = [
    {
      id: "a1",
      sequence: 1,
      transactionId: "tx-1",
      eventType: "transaction_created",
      timestamp: "2026-11-10T10:00:00.000Z",
      transactionDescription: "Initial supply",
      invoiceReference: "INV-100",
      changes: [],
    },
    {
      id: "a2",
      sequence: 2,
      transactionId: "tx-1",
      eventType: "invoice_attachment_added",
      timestamp: "2026-11-10T10:00:00.000Z",
      transactionDescription: "Initial supply",
      attachmentFilename: "spider-inv-100.png",
      changes: [],
    },
    {
      id: "a3",
      sequence: 3,
      transactionId: "tx-2",
      eventType: "transaction_deleted",
      timestamp: "2026-11-12T15:30:00.000Z",
      transactionDescription: "Duplicate entry",
      changes: [],
    },
  ];

  it("sorts audit events newest-first by timestamp then sequence", () => {
    const sorted = sortAuditEventsNewestFirst(events);
    expect(sorted.map((e) => e.id)).toEqual(["a3", "a2", "a1"]);
  });

  it("filters by search, eventType, and date range, returning empty on inverted range", () => {
    expect(
      filterAuditEvents(events, {
        search: "spider-inv-100",
        eventType: "all",
        startDate: "",
        endDate: "",
      }).map((e) => e.id)
    ).toEqual(["a2"]);

    expect(
      filterAuditEvents(events, {
        search: "",
        eventType: "transaction_deleted",
        startDate: "2026-11-11",
        endDate: "2026-11-12",
      }).map((e) => e.id)
    ).toEqual(["a3"]);

    expect(
      filterAuditEvents(events, {
        search: "",
        eventType: "all",
        startDate: "2026-11-15",
        endDate: "2026-11-10",
      })
    ).toEqual([]);
  });
});
