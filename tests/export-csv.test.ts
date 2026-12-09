import { describe, expect, it } from "vitest";
import { DEFAULT_APP_SETTINGS } from "@/constants/ledger";
import {
  buildAuditExportRows,
  buildAuditHistoryCsv,
  buildTransactionExportRows,
  buildTransactionsCsv,
} from "@/lib/export-csv";
import { buildLedgerReportHtml } from "@/lib/export-report";
import type { LedgerBootstrapState } from "@/lib/ledger-repository";

function makeState(): LedgerBootstrapState {
  return {
    verifiedRecords: [
      {
        id: "tx-payment",
        sequence: 1,
        date: "2026-12-01",
        createdAt: "2026-12-01T10:00:00.000Z",
        description: "Advance NEFT",
        invoiceReference: "INV-100",
        paidPaise: 1_000_000,
        billedPaise: 0,
        attachments: [
          {
            id: "attachment-one",
            transactionId: "tx-payment",
            filename: "invoice, signed.png",
            mimeType: "image/png",
            sizeBytes: 5,
            previewUrl: "/api/attachments/attachment-one",
            createdAt: "2026-12-01T10:00:00.000Z",
          },
          {
            id: "attachment-two",
            transactionId: "tx-payment",
            filename: "second \"copy\".jpg",
            mimeType: "image/jpeg",
            sizeBytes: 5,
            previewUrl: "/api/attachments/attachment-two",
            createdAt: "2026-12-01T10:01:00.000Z",
          },
        ],
      },
      {
        id: "tx-billing",
        sequence: 2,
        date: "2026-12-02",
        createdAt: "2026-12-02T11:00:00.000Z",
        description: "",
        invoiceReference: "INV-101, INV-102",
        paidPaise: 0,
        billedPaise: 1_200_000,
      },
      {
        id: "tx-combined",
        sequence: 3,
        date: "2026-12-03",
        createdAt: "2026-12-03T12:00:00.000Z",
        description:
          "Long note with a comma, quotes \"like this\", and a second line\nfor the supplier record.",
        paidPaise: 250_000,
        billedPaise: 125_000,
      },
      {
        id: "tx-excluded",
        sequence: 4,
        date: "2026-12-04",
        createdAt: "2026-12-04T13:00:00.000Z",
        description: "Reference only",
        paidPaise: 0,
        billedPaise: 500_000,
        inclusionStatus: "excluded_reference",
      },
    ],
    stagedRecords: [],
    recalculationPending: false,
    pendingFromDate: null,
    pendingEditedIds: [],
    auditEvents: [
      {
        id: "audit-1",
        sequence: 1,
        transactionId: "tx-payment",
        eventType: "transaction_created",
        timestamp: "2026-12-01T10:00:00.000Z",
        transactionDescription: "Advance NEFT",
        invoiceReference: "INV-100",
        changes: [
          {
            field: "Paid Amount",
            previousValue: "₹0.00",
            newValue: "₹10,000.00",
          },
          {
            field: "Transaction Date",
          previousValue: "2026-12-01",
          newValue: "2026-12-02",
          },
        ],
        summaryNote: "Paid ₹10,000.00",
      },
    ],
    settings: {
      ...DEFAULT_APP_SETTINGS,
      supplier: { ...DEFAULT_APP_SETTINGS.supplier, name: "North Star Supplies", code: "SUP-44" },
      business: { ...DEFAULT_APP_SETTINGS.business, businessName: "Market Street Store" },
    },
  };
}

describe("CSV export builders", () => {
  it("exports owner-readable transactions as Excel-compatible UTF-8 CSV", () => {
    const state = makeState();
    const csv = buildTransactionsCsv(state);
    const rows = buildTransactionExportRows(state);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(
      "Date (YYYYMMMDD),Supplier Name,Supplier ID,Business Name,Invoice Number,Description,Transaction Type,Paid Amount (INR),Billed Amount (INR),Resulting Balance (INR),Balance Status,Inclusion Status,Attachments"
    );
    expect(rows.map((row) => row.transactionType)).toEqual([
      "Combined",
      "Billing",
      "Payment",
      "Billing",
    ]);
    expect(csv).toContain("North Star Supplies,SUP-44,Market Street Store");
    expect(csv).toContain(
      '2026Dec02,North Star Supplies,SUP-44,Market Street Store,"INV-101, INV-102",—,Billing,₹0.00,"₹12,000.00","-₹2,000.00",Payable to Supplier,Included,—'
    );
    expect(csv).toContain('"₹10,000.00",Supplier Credit,Included');
    expect(csv).toContain("Excluded,—");
    expect(csv).toContain("invoice, signed.png (invoice attachment)");
    expect(csv).toContain('second ""copy"".jpg (invoice attachment)');
    expect(csv).toContain("Long note with a comma, quotes");
    expect(csv).toContain("for the supplier record.");
    expect(csv).not.toContain("undefined");
    expect(csv).not.toContain("null");
    expect(csv).not.toContain("tx-payment");
  });

  it("shows a zero resulting balance as settled", () => {
    const state = makeState();
    state.verifiedRecords.push({
      id: "tx-settled",
      sequence: 5,
      date: "2026-12-05",
      createdAt: "2026-12-05T14:00:00.000Z",
      description: "Final settlement",
      paidPaise: 75_000,
      billedPaise: 0,
    });

    const settledRow = buildTransactionExportRows(state).find(
      (row) => row.sourceId === "tx-settled"
    );
    expect(settledRow?.resultingBalance).toBe("₹0.00");
    expect(settledRow?.balanceStatus).toBe("Settled");
  });

  it("exports audit events as readable business fields without database identifiers", () => {
    const state = makeState();
    const csv = buildAuditHistoryCsv(state);
    const rows = buildAuditExportRows(state);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(
      "Sequence,Timestamp (IST),Supplier Name,Supplier ID,Business Name,Event Type,Affected Transaction,Transaction Date (YYYYMMMDD),Description,Invoice Number,Changed Field,Previous Value,New Value,Summary Note,Attachment Reference"
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].eventType).toBe("Transaction created");
    expect(rows[0].affectedTransaction).toContain("Invoice INV-100");
    expect(rows[0].changedField).toBe("Paid Amount");
    expect(rows[0].newValue).toBe("₹10,000.00");
    expect(csv).toContain("North Star Supplies,SUP-44,Market Street Store");
    expect(csv).toContain("Transaction Date,2026Dec01,2026Dec02");
    expect(csv).not.toContain("tx-payment");
    expect(csv).not.toContain("[object Object]");
    expect(csv).not.toContain("undefined");
  });

  it("keeps large audit histories complete and splits each field change into a row", () => {
    const state = makeState();
    state.auditEvents = Array.from({ length: 350 }, (_, index) => ({
      id: `audit-${index + 1}`,
      sequence: index + 1,
      transactionId: "tx-payment",
      eventType: "transaction_updated" as const,
      timestamp: `2026-12-01T10:${String(index % 60).padStart(2, "0")}:00.000Z`,
      transactionDescription: "Advance NEFT",
      invoiceReference: "INV-100",
      changes: [
        { field: "Description", previousValue: "Before", newValue: `After ${index + 1}` },
      ],
      summaryNote: `Audit note ${index + 1}`,
    }));

    const csv = buildAuditHistoryCsv(state);
    expect(buildAuditExportRows(state)).toHaveLength(350);
    expect(csv.split("\r\n")).toHaveLength(352);
    expect(csv).toContain("Audit note 350");
    expect(csv).not.toContain("Audit note 351");
  });
});

describe("PDF report builder", () => {
  it("builds a printable A4 report with summaries, readable data, and embedded invoice images", () => {
    const state = makeState();
    const html = buildLedgerReportHtml(
      state,
      { "attachment-one": "data:image/png;base64,aGVsbG8=" },
      new Date("2026-12-06T10:00:00.000Z")
    );

    expect(html).toContain("size: A4 landscape");
    expect(html).toContain("Supplier Ledger Report");
    expect(html).toContain("North Star Supplies");
    expect(html).toContain("SUP-44");
    expect(html).toContain("Market Street Store");
    expect(html).toContain("₹10,000.00");
    expect(html).toContain("Payable to Supplier");
    expect(html).toContain("Audit History");
    expect(html).toContain("Transaction created");
    expect(html).toContain('src="data:image/png;base64,aGVsbG8="');
    expect(html).toContain("second &quot;copy&quot;.jpg");
    expect(html).not.toContain("tx-payment");
    expect(html).not.toContain("undefined");
    expect(html).not.toContain("null");
  });
});
