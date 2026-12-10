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
  summary: LedgerSummary;
  deletedCount: number;
}

export function TransactionsSummary({
  summary,
  deletedCount,
}: TransactionsSummaryProps) {
  const statusLabel = getBalanceStatusLabel(summary.outstandingStatus);
  const interpretation = getBalanceInterpretationText(
    summary.outstandingPayablePaise
  );

  return (
    <section
      aria-label="Ledger summary"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      <SummaryCard
        prominent
        label="Supplier Credit Balance"
        value={formatINR(summary.outstandingPayablePaise)}
        description={interpretation}
        badge={
          <StatusBadge tone={summary.outstandingStatus}>
            {statusLabel}
          </StatusBadge>
        }
        icon={<Wallet className="h-4 w-4" />}
      />

      <SummaryCard
        tone="sapphire"
        label="Total Billed"
        value={formatINR(summary.totalBilledPaise)}
        description="Active supplier billing"
        icon={<ArrowUpRight className="h-4 w-4" />}
      />

      <SummaryCard
        tone="emerald"
        label="Total Paid"
        value={formatINR(summary.totalPaidPaise)}
        description="Active payments to supplier"
        icon={<ArrowDownLeft className="h-4 w-4" />}
      />

      <SummaryCard
        tone="teal"
        label="Active Transactions"
        value={String(summary.transactionCount)}
        description={
          deletedCount > 0
            ? `${deletedCount} in Recycle Bin`
            : "Active entries in register"
        }
        icon={<ListChecks className="h-4 w-4" />}
      />
    </section>
  );
}
