import {
  ArrowDownLeft,
  ArrowUpRight,
  ListChecks,
  Wallet,
} from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { SummaryCard } from "@/components/ui/SummaryCard";
import {
  formatINR,
  getBalanceInterpretationText,
  getBalanceStatusLabel,
} from "@/lib/finance";
import type { LedgerSummary } from "@/types/ledger";

interface TransactionsSummaryProps {
  verifiedSummary: LedgerSummary;
  recalculationPending: boolean;
  deletedCount: number;
}

export function TransactionsSummary({
  verifiedSummary,
  recalculationPending,
  deletedCount,
}: TransactionsSummaryProps) {
  const statusLabel = getBalanceStatusLabel(verifiedSummary.outstandingStatus);
  const interpretation = getBalanceInterpretationText(
    verifiedSummary.outstandingPayablePaise
  );

  return (
    <section
      aria-label="Ledger summary"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      <SummaryCard
        prominent
        label={
          recalculationPending
            ? "Last Verified Balance"
            : "Supplier Credit Balance"
        }
        value={formatINR(verifiedSummary.outstandingPayablePaise)}
        description={
          recalculationPending
            ? "Frozen at last verified snapshot until recalculation"
            : interpretation
        }
        badge={
          recalculationPending ? (
            <StatusBadge tone="pending">Balance Pending</StatusBadge>
          ) : (
            <StatusBadge tone={verifiedSummary.outstandingStatus}>
              {statusLabel}
            </StatusBadge>
          )
        }
        icon={<Wallet className="h-4 w-4" />}
      />

      <SummaryCard
        tone="sapphire"
        label={recalculationPending ? "Verified Billed" : "Total Billed"}
        value={formatINR(verifiedSummary.totalBilledPaise)}
        description={
          recalculationPending
            ? "Last verified billed total"
            : "Active supplier billing"
        }
        icon={<ArrowUpRight className="h-4 w-4" />}
      />

      <SummaryCard
        tone="emerald"
        label={recalculationPending ? "Verified Paid" : "Total Paid"}
        value={formatINR(verifiedSummary.totalPaidPaise)}
        description={
          recalculationPending
            ? "Last verified paid total"
            : "Active payments to supplier"
        }
        icon={<ArrowDownLeft className="h-4 w-4" />}
      />

      <SummaryCard
        tone="teal"
        label="Active Transactions"
        value={String(verifiedSummary.transactionCount)}
        description={
          deletedCount > 0
            ? `${deletedCount} soft-deleted in mock state`
            : "Active entries in register"
        }
        icon={<ListChecks className="h-4 w-4" />}
      />
    </section>
  );
}
