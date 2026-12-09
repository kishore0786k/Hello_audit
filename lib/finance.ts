import { isValidISODate } from "@/lib/formatters";
import type {
  BalanceStatus,
  LedgerSummary,
  LedgerTransaction,
  TransactionFilters,
  TransactionRecordInput,
  TransactionType,
} from "@/types/ledger";

export const INITIAL_OUTSTANDING_PAYABLE_PAISE = 0;

/** Max single-entry amount allowed in prototype UI (₹100,00,00,000.00) to stay well within safe integer paise. */
export const MAX_ENTRY_PAISE = 10_000_000_000;

/**
 * Core supplier ledger rule:
 * Supplier Credit Balance = Previous Balance + Paid Amount - Billed Amount.
 * Positive => supplier holds distributor credit; Zero => settled; Negative => payable to supplier.
 */
export function calculateOutstandingPayablePaise(
  previousBalancePaise: number,
  billedPaise: number,
  paidPaise: number
): number {
  return previousBalancePaise + paidPaise - billedPaise;
}

export function getBalanceStatus(balancePaise: number): BalanceStatus {
  if (balancePaise > 0) return "advance";
  if (balancePaise < 0) return "payable";
  return "settled";
}

export function getBalanceStatusLabel(status: BalanceStatus): string {
  switch (status) {
    case "advance":
      return "Supplier Credit";
    case "settled":
      return "Settled";
    case "payable":
      return "Payable to Supplier";
  }
}

export function getBalanceInterpretationText(balancePaise: number): string {
  const status = getBalanceStatus(balancePaise);
  switch (status) {
    case "advance":
      return "Supplier holds distributor credit";
    case "settled":
      return "Settled — zero balance";
    case "payable":
      return "Distributor owes supplier";
  }
}

export function deriveTransactionType(
  billedPaise: number,
  paidPaise: number
): TransactionType {
  if (billedPaise > 0 && paidPaise > 0) return "combined";
  if (billedPaise > 0) return "billing";
  return "payment";
}

export function getTransactionTypeLabel(type: TransactionType): string {
  switch (type) {
    case "payment":
      return "Payment";
    case "billing":
      return "Billing";
    case "combined":
      return "Payment & Billing";
  }
}

/**
 * Parses a decimal rupee input string into exact integer paise without floating-point drift.
 * Returns null if the input is not a valid non-negative monetary amount with at most 2 decimals.
 */
export function parseAmountInputToPaise(rawValue: string): number | null {
  const trimmed = rawValue.trim();
  if (trimmed === "") return 0;

  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }

  const [wholePart, fractionalPart = ""] = trimmed.split(".");
  const paise =
    Number.parseInt(wholePart, 10) * 100 +
    Number.parseInt(fractionalPart.padEnd(2, "0"), 10);

  if (!Number.isSafeInteger(paise) || paise < 0 || paise > MAX_ENTRY_PAISE) {
    return null;
  }

  return paise;
}

/**
 * Formats integer paise in Indian Rupee notation (e.g., ₹1,25,000.50 or -₹1,500.00)
 * using integer arithmetic to avoid binary floating-point rounding discrepancies.
 */
export function formatINR(paise: number): string {
  const isNegative = paise < 0;
  const absPaise = Math.abs(Math.trunc(paise));
  const wholeRupees = Math.trunc(absPaise / 100);
  const remainingPaise = absPaise % 100;

  const formattedWhole = new Intl.NumberFormat("en-IN").format(wholeRupees);
  const formattedFraction = String(remainingPaise).padStart(2, "0");

  return `${isNegative ? "-" : ""}₹${formattedWhole}.${formattedFraction}`;
}

export function compareTransactionsChronological(
  a: Pick<TransactionRecordInput, "date" | "createdAt" | "sequence">,
  b: Pick<TransactionRecordInput, "date" | "createdAt" | "sequence">
): number {
  const dateCompare = a.date.localeCompare(b.date);
  if (dateCompare !== 0) return dateCompare;

  if (a.createdAt && b.createdAt) {
    const createdCompare = a.createdAt.localeCompare(b.createdAt);
    if (createdCompare !== 0) return createdCompare;
  }

  return a.sequence - b.sequence;
}

/**
 * Computes chronological running balances from initial ₹0 across active (non-deleted, balance-included) records
 * and returns transactions ordered newest-first for ledger display alongside aggregated totals.
 */
export function recalculateLedger(
  records: readonly TransactionRecordInput[],
  initialOutstandingPaise: number = INITIAL_OUTSTANDING_PAYABLE_PAISE
): {
  transactionsNewestFirst: LedgerTransaction[];
  summary: LedgerSummary;
} {
  const chronological = records
    .filter(
      (record) =>
        !record.deletedAt && record.inclusionStatus !== "excluded_reference"
    )
    .sort(compareTransactionsChronological);

  let runningOutstanding = initialOutstandingPaise;
  let totalBilledPaise = 0;
  let totalPaidPaise = 0;

  const computed: LedgerTransaction[] = chronological.map((record) => {
    const previousOutstandingPaise = runningOutstanding;
    const resultingOutstandingPaise = calculateOutstandingPayablePaise(
      previousOutstandingPaise,
      record.billedPaise,
      record.paidPaise
    );

    runningOutstanding = resultingOutstandingPaise;
    totalBilledPaise += record.billedPaise;
    totalPaidPaise += record.paidPaise;

    return {
      ...record,
      type: deriveTransactionType(record.billedPaise, record.paidPaise),
      previousOutstandingPaise,
      resultingOutstandingPaise,
      resultingStatus: getBalanceStatus(resultingOutstandingPaise),
    };
  });

  return {
    transactionsNewestFirst: computed.reverse(),
    summary: {
      outstandingPayablePaise: runningOutstanding,
      outstandingStatus: getBalanceStatus(runningOutstanding),
      totalBilledPaise,
      totalPaidPaise,
      transactionCount: computed.length,
    },
  };
}

/**
 * Determines whether modifying a transaction's date or monetary amounts impacts
 * subsequent active transactions and therefore requires historical recalculation.
 */
export function doesEditAffectSubsequentBalances(
  records: readonly TransactionRecordInput[],
  original: TransactionRecordInput,
  updated: { date: string; billedPaise: number; paidPaise: number }
): boolean {
  const balanceFieldsChanged =
    original.date !== updated.date ||
    original.billedPaise !== updated.billedPaise ||
    original.paidPaise !== updated.paidPaise;

  if (!balanceFieldsChanged) return false;

  const otherActive = records.filter(
    (record) =>
      !record.deletedAt &&
      record.inclusionStatus !== "excluded_reference" &&
      record.id !== original.id
  );

  const updatedCandidate = {
    date: updated.date,
    createdAt: original.createdAt,
    sequence: original.sequence,
  };

  return otherActive.some(
    (other) =>
      compareTransactionsChronological(other, original) > 0 ||
      compareTransactionsChronological(other, updatedCandidate) > 0
  );
}

/**
 * Determines whether restoring a deleted transaction into the active balance
 * precedes any existing active ledger entry and thus requires historical recalculation.
 */
export function doesRestoringAffectSubsequentBalances(
  records: readonly TransactionRecordInput[],
  restoredRecord: TransactionRecordInput
): boolean {
  const activeRecords = records.filter(
    (record) =>
      !record.deletedAt &&
      record.inclusionStatus !== "excluded_reference" &&
      record.id !== restoredRecord.id
  );

  return activeRecords.some(
    (active) => compareTransactionsChronological(active, restoredRecord) > 0
  );
}

export function filterTransactions(
  transactions: readonly LedgerTransaction[],
  filters: TransactionFilters
): LedgerTransaction[] {
  const query = filters.search.trim().toLowerCase();

  return transactions.filter((tx) => {
    if (query.length > 0) {
      const descriptionMatch = tx.description.toLowerCase().includes(query);
      const invoiceMatch = (tx.invoiceReference ?? "")
        .toLowerCase()
        .includes(query);
      if (!descriptionMatch && !invoiceMatch) {
        return false;
      }
    }

    if (filters.startDate && tx.date < filters.startDate) {
      return false;
    }

    if (filters.endDate && tx.date > filters.endDate) {
      return false;
    }

    if (filters.type !== "all" && tx.type !== filters.type) {
      return false;
    }

    if (filters.status !== "all" && tx.resultingStatus !== filters.status) {
      return false;
    }

    return true;
  });
}

export interface TransactionValidationErrors {
  date?: string;
  description?: string;
  paidAmount?: string;
  billedAmount?: string;
  amountPair?: string;
}

export function validateTransactionEntryInput(input: {
  txType?: TransactionType;
  date: string;
  description: string;
  paidAmountRaw: string;
  billedAmountRaw: string;
  balanceLocked?: boolean;
  lockedPaidPaise?: number;
  lockedBilledPaise?: number;
}): {
  errors: TransactionValidationErrors;
  paidPaise: number | null;
  billedPaise: number | null;
  trimmedDescription: string;
} {
  const errors: TransactionValidationErrors = {};
  const trimmedDescription = input.description.trim();

  if (!input.balanceLocked && !isValidISODate(input.date)) {
    errors.date = "Select a valid transaction date.";
  }

  if (input.balanceLocked) {
    return {
      errors,
      paidPaise: input.lockedPaidPaise ?? 0,
      billedPaise: input.lockedBilledPaise ?? 0,
      trimmedDescription,
    };
  }

  const paidPaise = parseAmountInputToPaise(input.paidAmountRaw);
  const billedPaise = parseAmountInputToPaise(input.billedAmountRaw);

  if (paidPaise === null) {
    errors.paidAmount =
      "Enter a valid non-negative amount (up to 2 decimal places).";
  }

  if (billedPaise === null) {
    errors.billedAmount =
      "Enter a valid non-negative amount (up to 2 decimal places).";
  }

  if (
    paidPaise !== null &&
    billedPaise !== null &&
    paidPaise === 0 &&
    billedPaise === 0
  ) {
    errors.amountPair =
      "Enter a paid or billed amount greater than ₹0.00.";
  }

  return { errors, paidPaise, billedPaise, trimmedDescription };
}
