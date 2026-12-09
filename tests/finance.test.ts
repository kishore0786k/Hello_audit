import { describe, expect, it } from "vitest";
import {
  calculateOutstandingPayablePaise,
  compareTransactionsChronological,
  deriveTransactionType,
  doesEditAffectSubsequentBalances,
  doesRestoringAffectSubsequentBalances,
  filterTransactions,
  formatINR,
  getBalanceInterpretationText,
  getBalanceStatus,
  getBalanceStatusLabel,
  MAX_ENTRY_PAISE,
  parseAmountInputToPaise,
  recalculateLedger,
  validateTransactionEntryInput,
} from "@/lib/finance";
import type { TransactionRecordInput } from "@/types/ledger";

function makeRecord(
  overrides: Partial<TransactionRecordInput> & { id: string; sequence: number }
): TransactionRecordInput {
  return {
    date: "2026-11-10",
    description: "Supplier entry",
    billedPaise: 0,
    paidPaise: 0,
    ...overrides,
  };
}

describe("Integer-paise parsing, formatting, and validation", () => {
  it("parses valid rupee strings into exact integer paise", () => {
    expect(parseAmountInputToPaise("")).toBe(0);
    expect(parseAmountInputToPaise("   ")).toBe(0);
    expect(parseAmountInputToPaise("0")).toBe(0);
    expect(parseAmountInputToPaise("0.00")).toBe(0);
    expect(parseAmountInputToPaise("12")).toBe(1200);
    expect(parseAmountInputToPaise("12.5")).toBe(1250);
    expect(parseAmountInputToPaise("12.05")).toBe(1205);
    expect(parseAmountInputToPaise(" 92450.50 ")).toBe(9_245_050);
  });

  it("enforces MAX_ENTRY_PAISE boundary and rejects invalid inputs", () => {
    expect(parseAmountInputToPaise("100000000.00")).toBe(MAX_ENTRY_PAISE);
    expect(parseAmountInputToPaise("100000000.01")).toBeNull();
    expect(parseAmountInputToPaise("-10")).toBeNull();
    expect(parseAmountInputToPaise("12.345")).toBeNull();
    expect(parseAmountInputToPaise("12.")).toBeNull();
    expect(parseAmountInputToPaise(".50")).toBeNull();
    expect(parseAmountInputToPaise("1,000")).toBeNull();
    expect(parseAmountInputToPaise("abc")).toBeNull();
    expect(parseAmountInputToPaise("1e5")).toBeNull();
  });

  it("formats integer paise in Indian Rupee notation without floating-point drift", () => {
    expect(formatINR(0)).toBe("₹0.00");
    expect(formatINR(5)).toBe("₹0.05");
    expect(formatINR(150_000)).toBe("₹1,500.00");
    expect(formatINR(12_500_050)).toBe("₹1,25,000.50");
    expect(formatINR(-150_000)).toBe("-₹1,500.00");
    expect(formatINR(-5)).toBe("-₹0.05");
  });

  it("validates transaction entry inputs with optional description and independent paid/billed amounts", () => {
    const validPaymentOnly = validateTransactionEntryInput({
      date: "2026-11-10",
      description: "  NEFT payment  ",
      paidAmountRaw: "500.25",
      billedAmountRaw: "",
    });
    expect(validPaymentOnly.errors).toEqual({});
    expect(validPaymentOnly.paidPaise).toBe(50_025);
    expect(validPaymentOnly.billedPaise).toBe(0);
    expect(validPaymentOnly.trimmedDescription).toBe("NEFT payment");

    const validOptionalDesc = validateTransactionEntryInput({
      date: "2026-11-10",
      description: "   ",
      paidAmountRaw: "",
      billedAmountRaw: "1200",
    });
    expect(validOptionalDesc.errors).toEqual({});
    expect(validOptionalDesc.paidPaise).toBe(0);
    expect(validOptionalDesc.billedPaise).toBe(120_000);
    expect(validOptionalDesc.trimmedDescription).toBe("");

    const invalidBothZero = validateTransactionEntryInput({
      date: "2026-02-30",
      description: "",
      paidAmountRaw: "0",
      billedAmountRaw: "",
    });
    expect(invalidBothZero.errors.date).toBeDefined();
    expect(invalidBothZero.errors.description).toBeUndefined();
    expect(invalidBothZero.errors.amountPair).toBeDefined();
    expect(invalidBothZero.errors.paidAmount).toBeUndefined();
    expect(invalidBothZero.errors.billedAmount).toBeUndefined();

    const invalidNegative = validateTransactionEntryInput({
      date: "2026-11-10",
      description: "",
      paidAmountRaw: "-5",
      billedAmountRaw: "100",
    });
    expect(invalidNegative.errors.paidAmount).toBeDefined();
    expect(invalidNegative.errors.billedAmount).toBeUndefined();

    const lockedResult = validateTransactionEntryInput({
      date: "invalid-date",
      description: "Updated memo",
      paidAmountRaw: "invalid",
      billedAmountRaw: "invalid",
      balanceLocked: true,
      lockedPaidPaise: 0,
      lockedBilledPaise: 150_000,
    });
    expect(lockedResult.errors).toEqual({});
    expect(lockedResult.paidPaise).toBe(0);
    expect(lockedResult.billedPaise).toBe(150_000);
  });
});

describe("Supplier credit balance calculation and status semantics", () => {
  it("computes previous + paid - billed accurately across credit, zero, and payable states", () => {
    expect(calculateOutstandingPayablePaise(0, 4_850_000, 0)).toBe(-4_850_000);
    expect(calculateOutstandingPayablePaise(-4_850_000, 0, 5_000_000)).toBe(
      150_000
    );
    expect(calculateOutstandingPayablePaise(150_000, 150_000, 0)).toBe(0);
    expect(
      calculateOutstandingPayablePaise(-9_245_050, 1_825_000, 4_000_000)
    ).toBe(-7_070_050);
  });

  it("maps boundary balances to Supplier Credit (+), Settled (0), and Payable to Supplier (-)", () => {
    expect(getBalanceStatus(1)).toBe("advance");
    expect(getBalanceStatus(0)).toBe("settled");
    expect(getBalanceStatus(-1)).toBe("payable");

    expect(getBalanceStatusLabel("advance")).toBe("Supplier Credit");
    expect(getBalanceStatusLabel("settled")).toBe("Settled");
    expect(getBalanceStatusLabel("payable")).toBe("Payable to Supplier");

    expect(getBalanceInterpretationText(100)).toBe(
      "Supplier holds distributor credit"
    );
    expect(getBalanceInterpretationText(0)).toBe("Settled — zero balance");
    expect(getBalanceInterpretationText(-100)).toBe(
      "Distributor owes supplier"
    );
  });

  it("derives transaction type from billed and paid paise", () => {
    expect(deriveTransactionType(0, 100)).toBe("payment");
    expect(deriveTransactionType(100, 0)).toBe("billing");
    expect(deriveTransactionType(100, 50)).toBe("combined");
  });
});

describe("Chronological ordering and exclusions", () => {
  it("orders transactions by date, then createdAt, then sequence", () => {
    const records: TransactionRecordInput[] = [
      makeRecord({
        id: "tx-seq-3",
        sequence: 3,
        date: "2026-11-10",
        createdAt: "2026-11-10T09:00:00.000Z",
        billedPaise: 300,
      }),
      makeRecord({
        id: "tx-earlier-date",
        sequence: 99,
        date: "2026-11-05",
        createdAt: "2026-11-05T12:00:00.000Z",
        billedPaise: 100,
      }),
      makeRecord({
        id: "tx-seq-2",
        sequence: 2,
        date: "2026-11-10",
        createdAt: "2026-11-10T09:00:00.000Z",
        paidPaise: 50,
      }),
      makeRecord({
        id: "tx-earlier-time",
        sequence: 10,
        date: "2026-11-10",
        createdAt: "2026-11-10T08:00:00.000Z",
        billedPaise: 200,
      }),
    ];

    const sortedIds = [...records]
      .sort(compareTransactionsChronological)
      .map((r) => r.id);
    expect(sortedIds).toEqual([
      "tx-earlier-date",
      "tx-earlier-time",
      "tx-seq-2",
      "tx-seq-3",
    ]);

    const ledger = recalculateLedger(records);
    // Newest-first display order
    expect(ledger.transactionsNewestFirst.map((t) => t.id)).toEqual([
      "tx-seq-3",
      "tx-seq-2",
      "tx-earlier-time",
      "tx-earlier-date",
    ]);
    // Chronological running balances (prev + paid - billed): -100 -> -300 -> -250 -> -550
    const byId = new Map(
      ledger.transactionsNewestFirst.map((t) => [t.id, t])
    );
    expect(byId.get("tx-earlier-date")?.resultingOutstandingPaise).toBe(-100);
    expect(byId.get("tx-earlier-time")?.resultingOutstandingPaise).toBe(-300);
    expect(byId.get("tx-seq-2")?.resultingOutstandingPaise).toBe(-250);
    expect(byId.get("tx-seq-3")?.resultingOutstandingPaise).toBe(-550);
  });

  it("excludes soft-deleted and excluded_reference records from balances and totals", () => {
    const records: TransactionRecordInput[] = [
      makeRecord({
        id: "active-1",
        sequence: 1,
        date: "2026-11-01",
        billedPaise: 100_000,
      }),
      makeRecord({
        id: "deleted-1",
        sequence: 2,
        date: "2026-11-02",
        billedPaise: 500_000,
        deletedAt: "2026-11-03T10:00:00.000Z",
      }),
      makeRecord({
        id: "ref-only-1",
        sequence: 3,
        date: "2026-11-03",
        paidPaise: 900_000,
        inclusionStatus: "excluded_reference",
      }),
      makeRecord({
        id: "active-2",
        sequence: 4,
        date: "2026-11-04",
        paidPaise: 40_000,
        inclusionStatus: "included",
        deletedAt: null,
      }),
    ];

    const { transactionsNewestFirst, summary } = recalculateLedger(records);
    expect(transactionsNewestFirst.map((t) => t.id)).toEqual([
      "active-2",
      "active-1",
    ]);
    expect(summary).toEqual({
      outstandingPayablePaise: -60_000,
      outstandingStatus: "payable",
      totalBilledPaise: 100_000,
      totalPaidPaise: 40_000,
      transactionCount: 2,
    });
  });

  it("returns zeroed settled summary when no active records exist", () => {
    const { transactionsNewestFirst, summary } = recalculateLedger([]);
    expect(transactionsNewestFirst).toEqual([]);
    expect(summary).toEqual({
      outstandingPayablePaise: 0,
      outstandingStatus: "settled",
      totalBilledPaise: 0,
      totalPaidPaise: 0,
      transactionCount: 0,
    });
  });
});

describe("Historical edit & restore impact detection", () => {
  const baseRecords: TransactionRecordInput[] = [
    makeRecord({
      id: "t1",
      sequence: 1,
      date: "2026-11-01",
      createdAt: "2026-11-01T09:00:00.000Z",
      billedPaise: 100_000,
    }),
    makeRecord({
      id: "t2",
      sequence: 2,
      date: "2026-11-10",
      createdAt: "2026-11-10T09:00:00.000Z",
      paidPaise: 50_000,
    }),
    makeRecord({
      id: "t3-deleted",
      sequence: 3,
      date: "2026-11-15",
      billedPaise: 20_000,
      deletedAt: "2026-11-16T00:00:00.000Z",
    }),
  ];

  it("detects when edits affect subsequent active balances", () => {
    // Editing earlier t1's amount affects t2
    expect(
      doesEditAffectSubsequentBalances(baseRecords, baseRecords[0], {
        date: "2026-11-01",
        billedPaise: 120_000,
        paidPaise: 0,
      })
    ).toBe(true);

    // Editing latest active t2's amount (without moving date earlier) does not affect subsequent active rows
    expect(
      doesEditAffectSubsequentBalances(baseRecords, baseRecords[1], {
        date: "2026-11-10",
        billedPaise: 0,
        paidPaise: 60_000,
      })
    ).toBe(false);

    // Moving latest active t2 earlier than t1 affects subsequent balances
    expect(
      doesEditAffectSubsequentBalances(baseRecords, baseRecords[1], {
        date: "2026-10-25",
        billedPaise: 0,
        paidPaise: 50_000,
      })
    ).toBe(true);

    // Metadata-only change (same date & amounts) never requires recalculation
    expect(
      doesEditAffectSubsequentBalances(baseRecords, baseRecords[0], {
        date: "2026-11-01",
        billedPaise: 100_000,
        paidPaise: 0,
      })
    ).toBe(false);
  });

  it("detects when restoring a deleted transaction precedes active entries", () => {
    const oldDeleted = makeRecord({
      id: "old-del",
      sequence: 4,
      date: "2026-11-05",
      billedPaise: 10_000,
    });
    expect(doesRestoringAffectSubsequentBalances(baseRecords, oldDeleted)).toBe(
      true
    );

    const latestDeleted = makeRecord({
      id: "new-del",
      sequence: 5,
      date: "2026-11-20",
      billedPaise: 10_000,
    });
    expect(
      doesRestoringAffectSubsequentBalances(baseRecords, latestDeleted)
    ).toBe(false);
  });

  it("filters transactions by search, date range, type, and resulting status", () => {
    const { transactionsNewestFirst } = recalculateLedger(baseRecords);
    const filtered = filterTransactions(transactionsNewestFirst, {
      search: "supplier",
      startDate: "2026-11-05",
      endDate: "2026-11-12",
      type: "payment",
      status: "payable",
    });
    expect(filtered.map((t) => t.id)).toEqual(["t2"]);
  });

  it("verifies sequential Supplier Credit Balance scenarios (10k paid, 5k billed, 7k billed, 2k+2k)", () => {
    const t1 = makeRecord({
      id: "s1",
      sequence: 1,
      date: "2026-12-01",
      description: "",
      paidPaise: 1_000_000, // ₹10,000
      billedPaise: 0,
    });
    const r1 = recalculateLedger([t1]);
    expect(r1.summary.outstandingPayablePaise).toBe(1_000_000);
    expect(formatINR(r1.summary.outstandingPayablePaise)).toBe("₹10,000.00");
    expect(getBalanceStatusLabel(r1.summary.outstandingStatus)).toBe(
      "Supplier Credit"
    );

    const t2 = makeRecord({
      id: "s2",
      sequence: 2,
      date: "2026-12-02",
      description: "",
      paidPaise: 0,
      billedPaise: 500_000, // ₹5,000
    });
    const r2 = recalculateLedger([t1, t2]);
    expect(r2.summary.outstandingPayablePaise).toBe(500_000);
    expect(formatINR(r2.summary.outstandingPayablePaise)).toBe("₹5,000.00");
    expect(getBalanceStatusLabel(r2.summary.outstandingStatus)).toBe(
      "Supplier Credit"
    );

    const t3 = makeRecord({
      id: "s3",
      sequence: 3,
      date: "2026-12-03",
      description: "",
      paidPaise: 0,
      billedPaise: 700_000, // ₹7,000
    });
    const r3 = recalculateLedger([t1, t2, t3]);
    expect(r3.summary.outstandingPayablePaise).toBe(-200_000);
    expect(formatINR(r3.summary.outstandingPayablePaise)).toBe("-₹2,000.00");
    expect(getBalanceStatusLabel(r3.summary.outstandingStatus)).toBe(
      "Payable to Supplier"
    );

    const t4 = makeRecord({
      id: "s4",
      sequence: 4,
      date: "2026-12-04",
      description: "",
      paidPaise: 200_000, // ₹2,000
      billedPaise: 200_000, // ₹2,000
    });
    const r4 = recalculateLedger([t1, t2, t3, t4]);
    expect(r4.summary.outstandingPayablePaise).toBe(-200_000);

    // Standalone ₹2,000 paid + ₹2,000 billed from ₹0 opening balance => ₹0 Settled
    const rStandalone = recalculateLedger([t4]);
    expect(rStandalone.summary.outstandingPayablePaise).toBe(0);
    expect(formatINR(rStandalone.summary.outstandingPayablePaise)).toBe("₹0.00");
    expect(getBalanceStatusLabel(rStandalone.summary.outstandingStatus)).toBe(
      "Settled"
    );
  });
});
